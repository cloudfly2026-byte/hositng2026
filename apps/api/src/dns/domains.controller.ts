import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Param,
  Body,
  Req,
  UseGuards,
  BadRequestException,
  ForbiddenException,
  ConflictException,
  Optional,
  Inject,
} from '@nestjs/common';
import {
  SharedDomainService,
  DomainTargetType,
  DomainDnsMode,
  TenantDomainPolicy,
  DomainQuotaExceededError,
  DomainCapabilityDeniedError,
  DomainOwnershipConflictError,
  DnsValidationError,
  DnsConflictError,
  SubscriptionService,
  ProductCatalogService,
  AccessPolicyService,
  IUnitOfWork,
  PHP_HOSTING_NODE_IP,
  VIRTUAL_CONTAINER_NODE_IP,
} from '@cloudfly/domain';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { HttpRolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';

export interface RegisterRootDomainDto {
  domain: string;
  targetType: DomainTargetType;
  targetServiceId?: string;
  dnsMode?: DomainDnsMode;
  enableMailRecords?: boolean;
}

export interface CreateSubdomainDto {
  subdomainPrefix: string;
  targetType: DomainTargetType;
  targetServiceId?: string;
}

export interface RetargetDomainDto {
  newTargetType: DomainTargetType;
  targetServiceId?: string;
}

@Controller('domains')
@UseGuards(JwtAuthGuard)
export class DomainsController {
  constructor(
    private readonly sharedDomains: SharedDomainService,
    private readonly subscriptionService: SubscriptionService,
    private readonly catalog: ProductCatalogService,
    private readonly accessPolicy: AccessPolicyService,
    @Optional() @Inject('IUnitOfWork') private readonly uow?: IUnitOfWork
  ) {}

  private async resolveTenantDomainPolicy(req: any): Promise<TenantDomainPolicy> {
    const orgId = req?.user?.organizationId;
    if (!orgId) {
      throw new BadRequestException('organizationId no disponible en la sesión.');
    }

    const isOperator =
      Boolean(req.user?.isOperator) ||
      req.user?.roles?.includes('SUPER_ADMIN') ||
      req.user?.roles?.includes('OPERATOR');

    let linkedHestiaUser: string | undefined = req.user?.linkedHestiaUser;
    if (!linkedHestiaUser && this.uow?.memberships) {
      try {
        const list = await this.uow.memberships.listByOrganization(orgId);
        linkedHestiaUser = list.find((m) => m.linkedHestiaUser)?.linkedHestiaUser;
      } catch {
        // Fallback
      }
    }

    if (isOperator) {
      return {
        organizationId: orgId,
        maxDomains: 50,
        capabilities: ['platform_administration', 'web_hosting', 'cloud_apps', 'dns', 'emails'],
        linkedHestiaUser,
      };
    }

    const subs = await Promise.resolve(
      this.subscriptionService.getSubscriptionsByOrganization(orgId)
    );
    const activeSubs = subs.filter(
      (s) => s.status === 'ACTIVE' || s.status === 'GRACE_PERIOD'
    );

    let maxDomains = 0;
    const subContextItems = activeSubs.map((s) => {
      try {
        const ver = this.catalog.getVersionById(s.planVersionId);
        maxDomains += ver.quotas.maxDomains || 0;
        const plan = this.catalog.getPlanById(ver.planId);
        return {
          status: s.status,
          planVersionId: s.planVersionId,
          planCode: plan?.code,
          planCategory: plan?.product?.category,
        };
      } catch {
        maxDomains += 1;
        return {
          status: s.status,
          planVersionId: s.planVersionId,
        };
      }
    });

    const effective = this.accessPolicy.getEffectiveCapabilities({
      userId: req.user?.userId || 'usr',
      organization: {
        id: orgId,
        name: orgId,
        slug: orgId,
        isInternalPilot: orgId === 'org-velupi-internal',
      },
      role: req.user?.roles?.[0] || 'OWNER',
      subscriptions: subContextItems,
      isOperator: false,
    });

    return {
      organizationId: orgId,
      maxDomains,
      capabilities: effective.contractedCapabilities,
      linkedHestiaUser,
    };
  }

  private mapDomainError(err: any): never {
    if (err instanceof DomainCapabilityDeniedError) {
      throw new ForbiddenException(err.message);
    }
    if (err instanceof DomainQuotaExceededError || err instanceof DnsValidationError) {
      throw new BadRequestException(err.message);
    }
    if (err instanceof DomainOwnershipConflictError || err instanceof DnsConflictError) {
      throw new ConflictException(err.message);
    }
    throw new BadRequestException(err?.message || 'Error al procesar operación de dominio.');
  }

  @Get()
  async getDomainsOverview(@Req() req: any) {
    const policy = await this.resolveTenantDomainPolicy(req);
    const [domains, quota] = await Promise.all([
      this.sharedDomains.listOrganizationDomains(policy.organizationId),
      this.sharedDomains.getOrganizationDomainQuotaSummary(
        policy.organizationId,
        policy.maxDomains
      ),
    ]);

    const allowedTargets: DomainTargetType[] = [];
    if (
      policy.capabilities.includes('web_hosting') ||
      policy.capabilities.includes('platform_administration')
    ) {
      allowedTargets.push('PHP_HOSTING');
    }
    if (
      policy.capabilities.includes('cloud_apps') ||
      policy.capabilities.includes('platform_administration')
    ) {
      allowedTargets.push('VIRTUAL_CONTAINER');
    }

    return {
      organizationId: policy.organizationId,
      quota,
      allowedTargets,
      nameservers: ['ns1.velupi.com', 'ns2.velupi.com'],
      routingTargets: {
        PHP_HOSTING: PHP_HOSTING_NODE_IP,
        VIRTUAL_CONTAINER: VIRTUAL_CONTAINER_NODE_IP,
      },
      domains,
    };
  }

  @Post()
  @UseGuards(HttpRolesGuard)
  @Roles('OWNER', 'ADMIN', 'DEVELOPER')
  async registerRootDomain(@Body() body: RegisterRootDomainDto, @Req() req: any) {
    const policy = await this.resolveTenantDomainPolicy(req);
    try {
      return await this.sharedDomains.registerRootDomain({
        organizationId: policy.organizationId,
        domain: body.domain,
        targetType: body.targetType,
        targetServiceId: body.targetServiceId,
        dnsMode: body.dnsMode,
        enableMailRecords: body.enableMailRecords,
        policy,
      });
    } catch (err: any) {
      this.mapDomainError(err);
    }
  }

  @Post(':domain/subdomains')
  @UseGuards(HttpRolesGuard)
  @Roles('OWNER', 'ADMIN', 'DEVELOPER')
  async createSubdomain(
    @Param('domain') domain: string,
    @Body() body: CreateSubdomainDto,
    @Req() req: any
  ) {
    const policy = await this.resolveTenantDomainPolicy(req);
    try {
      return await this.sharedDomains.assignSubdomain({
        organizationId: policy.organizationId,
        rootDomain: domain,
        subdomainPrefix: body.subdomainPrefix,
        targetType: body.targetType,
        targetServiceId: body.targetServiceId,
        policy,
      });
    } catch (err: any) {
      this.mapDomainError(err);
    }
  }

  @Patch(':domain/target')
  @UseGuards(HttpRolesGuard)
  @Roles('OWNER', 'ADMIN')
  async retargetRootDomain(
    @Param('domain') domain: string,
    @Body() body: RetargetDomainDto,
    @Req() req: any
  ) {
    const policy = await this.resolveTenantDomainPolicy(req);
    try {
      return await this.sharedDomains.retargetRootDomain({
        organizationId: policy.organizationId,
        domain,
        newTargetType: body.newTargetType,
        targetServiceId: body.targetServiceId,
        policy,
      });
    } catch (err: any) {
      this.mapDomainError(err);
    }
  }

  @Delete(':domain/bindings/:bindingId')
  @UseGuards(HttpRolesGuard)
  @Roles('OWNER', 'ADMIN', 'DEVELOPER')
  async deleteSubdomainBinding(
    @Param('domain') domain: string,
    @Param('bindingId') bindingId: string,
    @Req() req: any
  ) {
    const policy = await this.resolveTenantDomainPolicy(req);
    try {
      const removed = await this.sharedDomains.removeBinding(
        policy.organizationId,
        domain,
        bindingId
      );
      return { success: removed };
    } catch (err: any) {
      this.mapDomainError(err);
    }
  }
}
