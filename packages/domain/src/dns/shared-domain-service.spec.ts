import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  SharedDomainService,
  DomainQuotaExceededError,
  DomainCapabilityDeniedError,
  DomainOwnershipConflictError,
  DomainTargetType,
  PHP_HOSTING_NODE_IP,
  VIRTUAL_CONTAINER_NODE_IP,
} from './shared-domain-service';
import { DnsManagerService, DnsConflictError } from './dns-manager';

describe('SharedDomainService — Multi-Node Domains, Subdomains & Plan Quotas (TDD)', () => {
  let dnsManager: DnsManagerService;
  let mockTransport: { executeCommand: ReturnType<typeof vi.fn> };
  let domainService: SharedDomainService;

  beforeEach(() => {
    dnsManager = new DnsManagerService();
    mockTransport = {
      executeCommand: vi.fn().mockResolvedValue({ returnCode: 0, output: '' }),
    };
    domainService = new SharedDomainService(dnsManager, mockTransport);
  });

  it('Use Case 1 (Hosting PHP Plan): registers a root domain routed to PHP Hosting node and blocks Virtual Container routing if lacking cloud_apps capability', async () => {
    const phpOnlyPolicy = {
      organizationId: 'org-php-1',
      maxDomains: 1,
      capabilities: ['web_hosting', 'dns', 'emails'],
      linkedHestiaUser: 'u_orgphp1',
    };

    const domain = await domainService.registerRootDomain({
      organizationId: 'org-php-1',
      domain: 'panaderia-sol.co',
      targetType: 'PHP_HOSTING',
      policy: phpOnlyPolicy,
    });

    expect(domain.domain).toBe('panaderia-sol.co');
    expect(domain.organizationId).toBe('org-php-1');
    expect(domain.bindings).toHaveLength(1);
    expect(domain.bindings[0].hostname).toBe('panaderia-sol.co');
    expect(domain.bindings[0].targetType).toBe('PHP_HOSTING');
    expect(domain.bindings[0].targetIp).toBe(PHP_HOSTING_NODE_IP);

    // Authoritative DNS zone created pointing @ to PHP node
    const zone = dnsManager.findZoneByDomain('panaderia-sol.co');
    expect(zone).not.toBeNull();
    const rootA = zone?.records.find((r) => r.name === '@' && r.type === 'A');
    expect(rootA?.value).toBe(PHP_HOSTING_NODE_IP);

    // Attempting to route a subdomain or root domain to VIRTUAL_CONTAINER without cloud_apps capability fails
    await expect(
      domainService.assignSubdomain({
        organizationId: 'org-php-1',
        rootDomain: 'panaderia-sol.co',
        subdomainPrefix: 'api',
        targetType: 'VIRTUAL_CONTAINER',
        targetServiceId: 'svc-1',
        policy: phpOnlyPolicy,
      })
    ).rejects.toThrow(DomainCapabilityDeniedError);
  });

  it('enforces maxDomains quota across active plan entitlements and blocks exceeding root domains', async () => {
    const policyMax2 = {
      organizationId: 'org-quota',
      maxDomains: 2,
      capabilities: ['web_hosting', 'dns'],
    };

    await domainService.registerRootDomain({
      organizationId: 'org-quota',
      domain: 'sitio-uno.com',
      targetType: 'PHP_HOSTING',
      policy: policyMax2,
    });

    await domainService.registerRootDomain({
      organizationId: 'org-quota',
      domain: 'sitio-dos.com',
      targetType: 'PHP_HOSTING',
      policy: policyMax2,
    });

    const summary = await domainService.getOrganizationDomainQuotaSummary('org-quota', policyMax2.maxDomains);
    expect(summary.usedRootDomains).toBe(2);
    expect(summary.maxDomains).toBe(2);
    expect(summary.remainingDomains).toBe(0);

    await expect(
      domainService.registerRootDomain({
        organizationId: 'org-quota',
        domain: 'sitio-tres.com',
        targetType: 'PHP_HOSTING',
        policy: policyMax2,
      })
    ).rejects.toThrow(DomainQuotaExceededError);
  });

  it('Use Case 2 (Virtual Container Root Domain): assigns root domain directly to Virtual Container node while preserving mail MX/A on mail host', async () => {
    const containerPolicy = {
      organizationId: 'org-vc-1',
      maxDomains: 3,
      capabilities: ['cloud_apps', 'dns', 'emails'],
      linkedHestiaUser: 'u_orgvc1',
    };

    const domain = await domainService.registerRootDomain({
      organizationId: 'org-vc-1',
      domain: 'saas-veloz.io',
      targetType: 'VIRTUAL_CONTAINER',
      targetServiceId: 'svc-nextjs-app',
      enableMailRecords: true,
      policy: containerPolicy,
    });

    expect(domain.bindings[0].targetType).toBe('VIRTUAL_CONTAINER');
    expect(domain.bindings[0].targetIp).toBe(VIRTUAL_CONTAINER_NODE_IP);
    expect(domain.bindings[0].targetServiceId).toBe('svc-nextjs-app');

    const zone = dnsManager.findZoneByDomain('saas-veloz.io');
    const rootA = zone?.records.find((r) => r.name === '@' && r.type === 'A');
    const wwwCname = zone?.records.find((r) => r.name === 'www' && r.type === 'CNAME');
    const mailA = zone?.records.find((r) => r.name === 'mail' && r.type === 'A');
    const mxRec = zone?.records.find((r) => r.name === '@' && r.type === 'MX');

    expect(rootA?.value).toBe(VIRTUAL_CONTAINER_NODE_IP);
    expect(wwwCname?.value).toBe('saas-veloz.io.');
    // Mail continues pointing cleanly to the mail/hosting node
    expect(mailA?.value).toBe(PHP_HOSTING_NODE_IP);
    expect(mxRec?.value).toBe('mail.saas-veloz.io.');
  });

  it('Use Case 3 (Hybrid Subdomain on Virtual Container from existing PHP root domain): creates api.<domain> without consuming extra root domain quota', async () => {
    const hybridPolicy = {
      organizationId: 'org-hybrid',
      maxDomains: 1, // Only 1 root domain allowed!
      capabilities: ['web_hosting', 'cloud_apps', 'dns'],
      linkedHestiaUser: 'u_orghybrid',
    };

    // 1. Root domain is registered on PHP Hosting (consumes 1/1 maxDomains)
    await domainService.registerRootDomain({
      organizationId: 'org-hybrid',
      domain: 'empresa-hibrida.com',
      targetType: 'PHP_HOSTING',
      policy: hybridPolicy,
    });

    // 2. Creates 'api.empresa-hibrida.com' pointing to Virtual Container (0 extra root quota!)
    const subBinding = await domainService.assignSubdomain({
      organizationId: 'org-hybrid',
      rootDomain: 'empresa-hibrida.com',
      subdomainPrefix: 'api',
      targetType: 'VIRTUAL_CONTAINER',
      targetServiceId: 'svc-nest-backend',
      policy: hybridPolicy,
    });

    expect(subBinding.hostname).toBe('api.empresa-hibrida.com');
    expect(subBinding.targetType).toBe('VIRTUAL_CONTAINER');
    expect(subBinding.targetIp).toBe(VIRTUAL_CONTAINER_NODE_IP);

    // Verify root @ stays on PHP Hosting while api points to Virtual Container
    const zone = dnsManager.findZoneByDomain('empresa-hibrida.com');
    const rootA = zone?.records.find((r) => r.name === '@' && r.type === 'A');
    const apiA = zone?.records.find((r) => r.name === 'api' && r.type === 'A');
    expect(rootA?.value).toBe(PHP_HOSTING_NODE_IP);
    expect(apiA?.value).toBe(VIRTUAL_CONTAINER_NODE_IP);

    // Verify quota is still 1/1
    const quota = await domainService.getOrganizationDomainQuotaSummary('org-hybrid', 1);
    expect(quota.usedRootDomains).toBe(1);

    // Verify authoritative DNS write command was dispatched
    expect(mockTransport.executeCommand).toHaveBeenCalledWith(
      'v-add-dns-record',
      expect.arrayContaining(['u_orghybrid', 'empresa-hibrida.com', 'api', 'A', VIRTUAL_CONTAINER_NODE_IP])
    );
  });

  it('prevents cross-tenant hijacking of an already registered root domain or creating subdomains under another tenant domain', async () => {
    const policyA = {
      organizationId: 'org-alpha',
      maxDomains: 5,
      capabilities: ['web_hosting', 'cloud_apps', 'dns'],
    };
    const policyB = {
      organizationId: 'org-bravo',
      maxDomains: 5,
      capabilities: ['web_hosting', 'cloud_apps', 'dns'],
    };

    await domainService.registerRootDomain({
      organizationId: 'org-alpha',
      domain: 'marca-protegida.com',
      targetType: 'PHP_HOSTING',
      policy: policyA,
    });

    // Org Bravo tries to register same root domain
    await expect(
      domainService.registerRootDomain({
        organizationId: 'org-bravo',
        domain: 'marca-protegida.com',
        targetType: 'VIRTUAL_CONTAINER',
        policy: policyB,
      })
    ).rejects.toThrow(DomainOwnershipConflictError);

    // Org Bravo tries to create subdomain under Org Alpha's domain
    await expect(
      domainService.assignSubdomain({
        organizationId: 'org-bravo',
        rootDomain: 'marca-protegida.com',
        subdomainPrefix: 'app',
        targetType: 'VIRTUAL_CONTAINER',
        policy: policyB,
      })
    ).rejects.toThrow(DomainOwnershipConflictError);
  });

  it('allows switching root domain target from PHP Hosting to Virtual Container when organization owns both capabilities', async () => {
    const comboPolicy = {
      organizationId: 'org-combo',
      maxDomains: 2,
      capabilities: ['web_hosting', 'cloud_apps', 'dns'],
      linkedHestiaUser: 'u_orgcombo',
    };

    await domainService.registerRootDomain({
      organizationId: 'org-combo',
      domain: 'migracion-nube.co',
      targetType: 'PHP_HOSTING',
      policy: comboPolicy,
    });

    const updated = await domainService.retargetRootDomain({
      organizationId: 'org-combo',
      domain: 'migracion-nube.co',
      newTargetType: 'VIRTUAL_CONTAINER',
      targetServiceId: 'svc-new-portal',
      policy: comboPolicy,
    });

    expect(updated.targetType).toBe('VIRTUAL_CONTAINER');
    expect(updated.targetIp).toBe(VIRTUAL_CONTAINER_NODE_IP);

    const zone = dnsManager.findZoneByDomain('migracion-nube.co');
    const rootA = zone?.records.find((r) => r.name === '@' && r.type === 'A');
    expect(rootA?.value).toBe(VIRTUAL_CONTAINER_NODE_IP);
  });
});
