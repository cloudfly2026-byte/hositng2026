import { describe, it, expect, beforeEach } from 'vitest';
import { ForbiddenException, BadRequestException, ConflictException } from '@nestjs/common';
import { DomainsController } from './domains.controller';
import {
  DnsManagerService,
  SharedDomainService,
  ProductCatalogService,
  SubscriptionService,
  AccessPolicyService,
  BillingCycle,
  OrderStatus,
} from '@cloudfly/domain';

describe('DomainsController — Multi-Node Shared Domains & Subdomains API (TDD)', () => {
  let controller: DomainsController;
  let catalog: ProductCatalogService;
  let subscriptionService: SubscriptionService;
  let policyService: AccessPolicyService;
  let sharedDomains: SharedDomainService;

  beforeEach(() => {
    catalog = new ProductCatalogService();
    catalog.initializeStandardCatalog();
    subscriptionService = new SubscriptionService();
    policyService = new AccessPolicyService(catalog);
    const dnsManager = new DnsManagerService();
    sharedDomains = new SharedDomainService(dnsManager);

    controller = new DomainsController(
      sharedDomains,
      subscriptionService,
      catalog,
      policyService
    );
  });

  const seedPaidSub = (orgId: string, planVersionId: string, orderId: string) => {
    subscriptionService.createSubscriptionFromPaidOrder({
      id: orderId,
      organizationId: orgId,
      orderNumber: `VEL-${orderId}`,
      status: OrderStatus.PAID,
      currency: 'COP',
      subtotalCents: 2200000,
      taxCents: 418000,
      totalCents: 2618000,
      idempotencyKey: `idem-${orderId}`,
      items: [
        {
          id: `it-${orderId}`,
          orderId,
          planVersionId,
          billingCycle: BillingCycle.MONTHLY,
          unitPriceCents: 2200000,
          quantity: 1,
        },
      ],
      createdAt: new Date(),
    });
  };

  it('resolves consolidated maxDomains quota from active subscriptions and lists tenant domains', async () => {
    seedPaidSub('org-php-basic', 'ver-php-basic-v1', 'ord-1');

    const req = {
      user: {
        userId: 'usr-1',
        organizationId: 'org-php-basic',
        roles: ['OWNER'],
        permissions: ['dns.read', 'dns.manage'],
      },
    };

    const overview = await controller.getDomainsOverview(req);
    expect(overview.quota.maxDomains).toBe(1);
    expect(overview.quota.usedRootDomains).toBe(0);
    expect(overview.allowedTargets).toContain('PHP_HOSTING');
    expect(overview.allowedTargets).not.toContain('VIRTUAL_CONTAINER');
  });

  it('registers a root domain on PHP_HOSTING and blocks VIRTUAL_CONTAINER when tenant only has PHP Basic plan', async () => {
    seedPaidSub('org-php-only', 'ver-php-basic-v1', 'ord-2');

    const req = {
      user: {
        userId: 'usr-1',
        organizationId: 'org-php-only',
        roles: ['OWNER'],
        permissions: ['dns.read', 'dns.manage'],
      },
    };

    // Trying VIRTUAL_CONTAINER without cloud_apps plan throws ForbiddenException
    await expect(
      controller.registerRootDomain(
        {
          domain: 'solo-php.co',
          targetType: 'VIRTUAL_CONTAINER',
        },
        req
      )
    ).rejects.toThrow(ForbiddenException);

    // Registering on PHP_HOSTING succeeds
    const created = await controller.registerRootDomain(
      {
        domain: 'solo-php.co',
        targetType: 'PHP_HOSTING',
      },
      req
    );

    expect(created.domain).toBe('solo-php.co');
    expect(created.bindings[0].targetType).toBe('PHP_HOSTING');

    // Second root domain exceeds maxDomains (1) -> BadRequestException
    await expect(
      controller.registerRootDomain(
        {
          domain: 'segundo-php.co',
          targetType: 'PHP_HOSTING',
        },
        req
      )
    ).rejects.toThrow(BadRequestException);
  });

  it('sums maxDomains across Hosting PHP + Virtual Containers plans and allows creating hybrid subdomains on Virtual Containers', async () => {
    seedPaidSub('org-combo-1', 'ver-php-basic-v1', 'ord-3'); // maxDomains = 1
    seedPaidSub('org-combo-1', 'ver-cloud-apps-pro-v1', 'ord-4'); // maxDomains = 3

    const req = {
      user: {
        userId: 'usr-1',
        organizationId: 'org-combo-1',
        roles: ['OWNER'],
        permissions: ['dns.read', 'dns.manage', 'apps.deploy'],
      },
    };

    const overview = await controller.getDomainsOverview(req);
    expect(overview.quota.maxDomains).toBe(4);
    expect(overview.allowedTargets).toEqual(
      expect.arrayContaining(['PHP_HOSTING', 'VIRTUAL_CONTAINER'])
    );

    // 1. Root domain on PHP Hosting
    await controller.registerRootDomain(
      {
        domain: 'portal-empresa.com',
        targetType: 'PHP_HOSTING',
      },
      req
    );

    // 2. Subdomain 'api.portal-empresa.com' on Virtual Container
    const sub = await controller.createSubdomain(
      'portal-empresa.com',
      {
        subdomainPrefix: 'api',
        targetType: 'VIRTUAL_CONTAINER',
        targetServiceId: 'svc-api-1',
      },
      req
    );

    expect(sub.hostname).toBe('api.portal-empresa.com');
    expect(sub.targetType).toBe('VIRTUAL_CONTAINER');

    // Cross-tenant attempt to add subdomain on org-combo-1's domain is rejected
    const attackerReq = {
      user: {
        userId: 'usr-evil',
        organizationId: 'org-evil',
        roles: ['OWNER'],
        permissions: ['dns.manage'],
      },
    };
    await expect(
      controller.createSubdomain(
        'portal-empresa.com',
        {
          subdomainPrefix: 'hack',
          targetType: 'PHP_HOSTING',
        },
        attackerReq
      )
    ).rejects.toThrow(ConflictException);
  });
});
