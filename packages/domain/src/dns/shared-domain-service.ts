import { DnsManagerService, DnsZone, DnsValidationError } from './dns-manager';
import { HestiaTransport } from '../hosting/hosting-management';

export const PHP_HOSTING_NODE_IP = process.env.HOSTING_DEFAULT_IP || '89.117.147.134';
export const VIRTUAL_CONTAINER_NODE_IP = process.env.VIRTUAL_CONTAINER_NODE_IP || '169.58.220.244';

export type DomainTargetType = 'PHP_HOSTING' | 'VIRTUAL_CONTAINER';
export type DomainDnsMode = 'VELUPI_NS' | 'EXTERNAL';

export interface TenantDomainPolicy {
  organizationId: string;
  maxDomains: number;
  capabilities: string[];
  linkedHestiaUser?: string;
}

export interface DomainBinding {
  id: string;
  rootDomain: string;
  organizationId: string;
  hostname: string; // e.g. 'miempresa.com' or 'api.miempresa.com'
  subdomainPrefix?: string; // undefined for root '@', or 'api', 'tienda', etc.
  targetType: DomainTargetType;
  targetIp: string;
  targetServiceId?: string;
  sslStatus: 'PENDING_DNS' | 'ACTIVE' | 'FAILED';
  createdAt: Date;
}

export interface ManagedRootDomain {
  id: string;
  organizationId: string;
  domain: string;
  zoneId: string;
  dnsMode: DomainDnsMode;
  mailEnabled: boolean;
  bindings: DomainBinding[];
  createdAt: Date;
}

export interface RegisterRootDomainInput {
  organizationId: string;
  domain: string;
  targetType: DomainTargetType;
  targetServiceId?: string;
  dnsMode?: DomainDnsMode;
  enableMailRecords?: boolean;
  policy: TenantDomainPolicy;
}

export interface AssignSubdomainInput {
  organizationId: string;
  rootDomain: string;
  subdomainPrefix: string;
  targetType: DomainTargetType;
  targetServiceId?: string;
  policy: TenantDomainPolicy;
}

export interface RetargetRootDomainInput {
  organizationId: string;
  domain: string;
  newTargetType: DomainTargetType;
  targetServiceId?: string;
  policy: TenantDomainPolicy;
}

export interface DomainQuotaSummary {
  organizationId: string;
  usedRootDomains: number;
  maxDomains: number;
  remainingDomains: number;
}

export class DomainQuotaExceededError extends Error {
  constructor(used: number, max: number) {
    super(
      `Se alcanzó el límite de dominios raíz de tu plan (${used}/${max}). Amplía tu plan para registrar dominios adicionales.`
    );
    this.name = 'DomainQuotaExceededError';
  }
}

export class DomainCapabilityDeniedError extends Error {
  constructor(targetType: DomainTargetType) {
    const label =
      targetType === 'VIRTUAL_CONTAINER' ? 'Contenedores Virtuales' : 'Hosting PHP';
    super(`Tu plan activo no incluye acceso a despliegues en ${label}.`);
    this.name = 'DomainCapabilityDeniedError';
  }
}

export class DomainOwnershipConflictError extends Error {
  constructor(domain: string) {
    super(`El dominio '${domain}' no pertenece a esta organización o ya se encuentra registrado.`);
    this.name = 'DomainOwnershipConflictError';
  }
}

export class SharedDomainService {
  private rootDomains: Map<string, ManagedRootDomain> = new Map(); // normalized domain -> ManagedRootDomain

  constructor(
    private readonly dnsManager: DnsManagerService,
    private readonly dnsTransport?: HestiaTransport
  ) {}

  private resolveTargetIp(targetType: DomainTargetType): string {
    return targetType === 'VIRTUAL_CONTAINER' ? VIRTUAL_CONTAINER_NODE_IP : PHP_HOSTING_NODE_IP;
  }

  private assertTargetCapability(targetType: DomainTargetType, policy: TenantDomainPolicy): void {
    const caps = new Set(policy.capabilities || []);
    if (caps.has('platform_administration')) return;

    if (targetType === 'PHP_HOSTING' && !caps.has('web_hosting')) {
      throw new DomainCapabilityDeniedError('PHP_HOSTING');
    }
    if (targetType === 'VIRTUAL_CONTAINER' && !caps.has('cloud_apps')) {
      throw new DomainCapabilityDeniedError('VIRTUAL_CONTAINER');
    }
  }

  private sanitizeDnsUser(orgId: string, linkedHestiaUser?: string): string {
    if (linkedHestiaUser && linkedHestiaUser.trim()) {
      return linkedHestiaUser.trim();
    }
    const clean = orgId.toLowerCase().replace(/[^a-z0-9]/g, '');
    return `u_${clean.slice(-10)}`;
  }

  async getOrganizationDomainQuotaSummary(
    organizationId: string,
    maxDomains: number
  ): Promise<DomainQuotaSummary> {
    const used = Array.from(this.rootDomains.values()).filter(
      (d) => d.organizationId === organizationId
    ).length;
    return {
      organizationId,
      usedRootDomains: used,
      maxDomains,
      remainingDomains: Math.max(0, maxDomains - used),
    };
  }

  async listOrganizationDomains(organizationId: string): Promise<ManagedRootDomain[]> {
    return Array.from(this.rootDomains.values()).filter(
      (d) => d.organizationId === organizationId
    );
  }

  async registerRootDomain(input: RegisterRootDomainInput): Promise<ManagedRootDomain> {
    const normalizedDomain = input.domain.toLowerCase().trim();
    if (
      !/^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)+$/.test(
        normalizedDomain
      )
    ) {
      throw new DnsValidationError(`Dominio inválido: '${input.domain}'`);
    }

    if (input.policy.organizationId !== input.organizationId) {
      throw new DomainOwnershipConflictError(normalizedDomain);
    }

    // 1. Validate target capability against active plan
    this.assertTargetCapability(input.targetType, input.policy);

    // 2. Prevent cross-tenant or duplicate domain ownership
    const existing = this.rootDomains.get(normalizedDomain);
    if (existing) {
      throw new DomainOwnershipConflictError(normalizedDomain);
    }

    // 3. Enforce maxDomains quota from plan entitlements
    const quota = await this.getOrganizationDomainQuotaSummary(
      input.organizationId,
      input.policy.maxDomains
    );
    if (quota.usedRootDomains >= input.policy.maxDomains) {
      throw new DomainQuotaExceededError(quota.usedRootDomains, input.policy.maxDomains);
    }

    const targetIp = this.resolveTargetIp(input.targetType);

    // 4. Create or reconcile DNS zone in DnsManagerService
    let zone: DnsZone | null = this.dnsManager.findZoneByDomain(normalizedDomain);
    if (!zone) {
      zone = this.dnsManager.createZone({
        organizationId: input.organizationId,
        domain: normalizedDomain,
        primaryNs: 'ns1.velupi.com',
        secondaryNs: 'ns2.velupi.com',
      });
    } else if (zone.organizationId !== input.organizationId) {
      throw new DomainOwnershipConflictError(normalizedDomain);
    }

    // Update '@' A record to point to the selected target node IP
    const rootARecord = zone.records.find((r) => r.name === '@' && r.type === 'A');
    if (rootARecord) {
      rootARecord.value = targetIp;
    } else {
      this.dnsManager.addRecord({
        zoneId: zone.id,
        name: '@',
        type: 'A',
        value: targetIp,
        ttl: 3600,
      });
    }

    // Ensure 'www' CNAME exists
    if (!zone.records.some((r) => r.name === 'www')) {
      this.dnsManager.addRecord({
        zoneId: zone.id,
        name: 'www',
        type: 'CNAME',
        value: `${normalizedDomain}.`,
        ttl: 3600,
      });
    }

    // Optionally configure mail records pointing to Mail / Hosting node even if web is on Virtual Container
    const mailEnabled =
      input.enableMailRecords ?? input.policy.capabilities.includes('emails');
    if (mailEnabled) {
      if (!zone.records.some((r) => r.name === 'mail')) {
        this.dnsManager.addRecord({
          zoneId: zone.id,
          name: 'mail',
          type: 'A',
          value: PHP_HOSTING_NODE_IP,
          ttl: 3600,
        });
      }
      if (!zone.records.some((r) => r.name === '@' && r.type === 'MX')) {
        this.dnsManager.addRecord({
          zoneId: zone.id,
          name: '@',
          type: 'MX',
          value: `mail.${normalizedDomain}.`,
          priority: 10,
          ttl: 3600,
        });
      }
    }

    // 5. Propagate to authoritative DNS provider if transport is configured
    if (this.dnsTransport) {
      const dnsUser = this.sanitizeDnsUser(input.organizationId, input.policy.linkedHestiaUser);
      try {
        await this.dnsTransport.executeCommand('v-add-dns-domain', [
          dnsUser,
          normalizedDomain,
          targetIp,
          'ns1.velupi.com',
          'ns2.velupi.com',
          'yes',
        ]);
      } catch {
        // Non-fatal fallback in offline/dev mode
      }
    }

    const rootBinding: DomainBinding = {
      id: `bind-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      rootDomain: normalizedDomain,
      organizationId: input.organizationId,
      hostname: normalizedDomain,
      targetType: input.targetType,
      targetIp,
      targetServiceId: input.targetServiceId,
      sslStatus: 'PENDING_DNS',
      createdAt: new Date(),
    };

    const managed: ManagedRootDomain = {
      id: `dom-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      organizationId: input.organizationId,
      domain: normalizedDomain,
      zoneId: zone.id,
      dnsMode: input.dnsMode || 'VELUPI_NS',
      mailEnabled,
      bindings: [rootBinding],
      createdAt: new Date(),
    };

    this.rootDomains.set(normalizedDomain, managed);
    return managed;
  }

  async assignSubdomain(input: AssignSubdomainInput): Promise<DomainBinding> {
    const normalizedRoot = input.rootDomain.toLowerCase().trim();
    const cleanPrefix = input.subdomainPrefix.toLowerCase().trim().replace(/\.+$/, '');

    if (!/^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/.test(cleanPrefix)) {
      throw new DnsValidationError(`Prefijo de subdominio inválido: '${input.subdomainPrefix}'`);
    }

    const managed = this.rootDomains.get(normalizedRoot);
    if (!managed || managed.organizationId !== input.organizationId) {
      throw new DomainOwnershipConflictError(normalizedRoot);
    }

    // Validate capability for target node (e.g. cloud_apps for VIRTUAL_CONTAINER)
    this.assertTargetCapability(input.targetType, input.policy);

    const fullHostname = `${cleanPrefix}.${normalizedRoot}`;
    if (managed.bindings.some((b) => b.hostname === fullHostname)) {
      throw new DomainOwnershipConflictError(fullHostname);
    }

    const targetIp = this.resolveTargetIp(input.targetType);

    // Add A record to the existing DNS zone (enforces RFC 1912 automatically)
    this.dnsManager.addRecord({
      zoneId: managed.zoneId,
      name: cleanPrefix,
      type: 'A',
      value: targetIp,
      ttl: 3600,
    });

    if (this.dnsTransport) {
      const dnsUser = this.sanitizeDnsUser(input.organizationId, input.policy.linkedHestiaUser);
      try {
        await this.dnsTransport.executeCommand('v-add-dns-record', [
          dnsUser,
          normalizedRoot,
          cleanPrefix,
          'A',
          targetIp,
          'no',
          'yes',
        ]);
      } catch {
        // Non-fatal fallback
      }
    }

    const binding: DomainBinding = {
      id: `bind-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      rootDomain: normalizedRoot,
      organizationId: input.organizationId,
      hostname: fullHostname,
      subdomainPrefix: cleanPrefix,
      targetType: input.targetType,
      targetIp,
      targetServiceId: input.targetServiceId,
      sslStatus: 'PENDING_DNS',
      createdAt: new Date(),
    };

    managed.bindings.push(binding);
    return binding;
  }

  async retargetRootDomain(input: RetargetRootDomainInput): Promise<DomainBinding> {
    const normalizedRoot = input.domain.toLowerCase().trim();
    const managed = this.rootDomains.get(normalizedRoot);
    if (!managed || managed.organizationId !== input.organizationId) {
      throw new DomainOwnershipConflictError(normalizedRoot);
    }

    this.assertTargetCapability(input.newTargetType, input.policy);

    const newIp = this.resolveTargetIp(input.newTargetType);
    const rootBinding = managed.bindings.find((b) => b.hostname === normalizedRoot);
    if (!rootBinding) {
      throw new DnsValidationError(`Binding raíz no encontrado para '${normalizedRoot}'`);
    }

    rootBinding.targetType = input.newTargetType;
    rootBinding.targetIp = newIp;
    rootBinding.targetServiceId = input.targetServiceId;

    const zone = this.dnsManager.getZone(managed.zoneId);
    if (zone) {
      const rootA = zone.records.find((r) => r.name === '@' && r.type === 'A');
      if (rootA) {
        rootA.value = newIp;
      }
    }

    return rootBinding;
  }

  async removeBinding(organizationId: string, rootDomain: string, bindingId: string): Promise<boolean> {
    const normalizedRoot = rootDomain.toLowerCase().trim();
    const managed = this.rootDomains.get(normalizedRoot);
    if (!managed || managed.organizationId !== organizationId) {
      throw new DomainOwnershipConflictError(normalizedRoot);
    }

    const idx = managed.bindings.findIndex((b) => b.id === bindingId);
    if (idx === -1) return false;

    const binding = managed.bindings[idx];
    // Prevent removing root binding via removeBinding (root domain deletion removes whole zone)
    if (!binding.subdomainPrefix) {
      throw new DnsValidationError('Para eliminar el dominio principal debes dar de baja el dominio raíz completo.');
    }

    const zone = this.dnsManager.getZone(managed.zoneId);
    if (zone) {
      const rec = zone.records.find((r) => r.name === binding.subdomainPrefix && r.type === 'A');
      if (rec) {
        this.dnsManager.deleteRecord(zone.id, rec.id);
      }
    }

    managed.bindings.splice(idx, 1);
    return true;
  }
}
