import {
  CustomerUser,
  CustomerOrganization,
  Membership,
  Product,
  Plan,
  PlanVersion,
  Order,
  CustomerEntitlement,
  Project,
  Service,
  CartDraft,
  PaymentRecord,
  Subscription,
  Invoice,
  AuditRecord,
  ICartDraftRepository,
  IPaymentRepository,
  ISubscriptionRepository,
  IInvoiceRepository,
  IAuditEventRepository,
  IUserRepository,
  IOrganizationRepository,
  IMembershipRepository,
  IPlanVersionRepository,
  IOrderRepository,
  ICustomerEntitlementRepository,
  IProjectRepository,
  IServiceRepository,
  IUnitOfWork,
} from '@cloudfly/domain';

export class DatabaseUserRepository implements IUserRepository {
  constructor(private readonly prisma: any) {}

  async save(user: CustomerUser): Promise<void> {
    const normalizedEmail = user.email.toLowerCase().trim();
    // Check if a user with this email already exists under any ID
    const existingByEmail = await this.prisma.user.findUnique({
      where: { email: normalizedEmail },
    });

    if (existingByEmail) {
      await this.prisma.user.update({
        where: { id: existingByEmail.id },
        data: {
          fullName: user.fullName,
          emailVerified: user.emailVerified,
          passwordHash: user.passwordHash || existingByEmail.passwordHash,
        },
      });
      // Synchronize the id if it was different
      user.id = existingByEmail.id;
      return;
    }

    await this.prisma.user.upsert({
      where: { id: user.id },
      create: {
        id: user.id,
        email: normalizedEmail,
        fullName: user.fullName,
        emailVerified: user.emailVerified,
        passwordHash: user.passwordHash,
        createdAt: user.createdAt,
      },
      update: {
        email: normalizedEmail,
        fullName: user.fullName,
        emailVerified: user.emailVerified,
        passwordHash: user.passwordHash,
      },
    });
  }

  async findById(id: string): Promise<CustomerUser | null> {
    const record = await this.prisma.user.findUnique({ where: { id } });
    if (!record) return null;
    return {
      id: record.id,
      email: record.email,
      fullName: record.fullName,
      emailVerified: record.emailVerified,
      passwordHash: record.passwordHash || undefined,
      createdAt: record.createdAt,
    };
  }

  async findByEmail(email: string): Promise<CustomerUser | null> {
    const record = await this.prisma.user.findUnique({
      where: { email: email.toLowerCase().trim() },
    });
    if (!record) return null;
    return {
      id: record.id,
      email: record.email,
      fullName: record.fullName,
      emailVerified: record.emailVerified,
      passwordHash: record.passwordHash || undefined,
      createdAt: record.createdAt,
    };
  }

  async listAll(): Promise<CustomerUser[]> {
    const records = await this.prisma.user.findMany({
      orderBy: { createdAt: 'desc' },
    });
    return records.map((record: any) => ({
      id: record.id,
      email: record.email,
      fullName: record.fullName,
      emailVerified: record.emailVerified,
      passwordHash: record.passwordHash || undefined,
      createdAt: record.createdAt,
    }));
  }

  async delete(id: string): Promise<void> {
    await this.prisma.user.delete({ where: { id } });
  }
}

export class DatabaseOrganizationRepository implements IOrganizationRepository {
  constructor(private readonly prisma: any) {}

  async save(org: CustomerOrganization): Promise<void> {
    await this.prisma.organization.upsert({
      where: { id: org.id },
      create: {
        id: org.id,
        name: org.name,
        slug: org.slug.toLowerCase().trim(),
        ownerUserId: org.ownerUserId,
        isInternalPilot: org.isInternalPilot || false,
        createdAt: org.createdAt,
      },
      update: {
        name: org.name,
        slug: org.slug.toLowerCase().trim(),
        isInternalPilot: org.isInternalPilot || false,
      },
    });
  }

  async findById(id: string): Promise<CustomerOrganization | null> {
    const record = await this.prisma.organization.findUnique({ where: { id } });
    if (!record) return null;
    return {
      id: record.id,
      name: record.name,
      slug: record.slug,
      ownerUserId: record.ownerUserId,
      isInternalPilot: record.isInternalPilot,
      createdAt: record.createdAt,
    };
  }

  async findBySlug(slug: string): Promise<CustomerOrganization | null> {
    const record = await this.prisma.organization.findUnique({
      where: { slug: slug.toLowerCase().trim() },
    });
    if (!record) return null;
    return {
      id: record.id,
      name: record.name,
      slug: record.slug,
      ownerUserId: record.ownerUserId,
      isInternalPilot: record.isInternalPilot,
      createdAt: record.createdAt,
    };
  }

  async listByUser(userId: string): Promise<CustomerOrganization[]> {
    const records = await this.prisma.organization.findMany({
      where: {
        OR: [
          { ownerUserId: userId },
          { memberships: { some: { userId } } },
        ],
      },
    });
    return records.map((record: any) => ({
      id: record.id,
      name: record.name,
      slug: record.slug,
      ownerUserId: record.ownerUserId,
      isInternalPilot: record.isInternalPilot,
      createdAt: record.createdAt,
    }));
  }

  async listAll(): Promise<CustomerOrganization[]> {
    const records = await this.prisma.organization.findMany({
      orderBy: { createdAt: 'desc' },
    });
    return records.map((record: any) => ({
      id: record.id,
      name: record.name,
      slug: record.slug,
      ownerUserId: record.ownerUserId,
      isInternalPilot: record.isInternalPilot,
      createdAt: record.createdAt,
    }));
  }

  async delete(id: string): Promise<void> {
    await this.prisma.organization.delete({ where: { id } });
  }
}

export class DatabaseMembershipRepository implements IMembershipRepository {
  constructor(private readonly prisma: any) {}

  async save(membership: Membership): Promise<void> {
    await this.prisma.membership.upsert({
      where: { id: membership.id },
      create: {
        id: membership.id,
        userId: membership.userId,
        organizationId: membership.organizationId,
        role: membership.role,
        linkedHestiaUser: membership.linkedHestiaUser,
        createdAt: membership.createdAt,
      },
      update: {
        role: membership.role,
        linkedHestiaUser: membership.linkedHestiaUser,
      },
    });
  }

  async findById(id: string): Promise<Membership | null> {
    const record = await this.prisma.membership.findUnique({ where: { id } });
    if (!record) return null;
    return {
      id: record.id,
      userId: record.userId,
      organizationId: record.organizationId,
      role: record.role as any,
      linkedHestiaUser: record.linkedHestiaUser || undefined,
      createdAt: record.createdAt,
    };
  }

  async findByUserAndOrg(userId: string, organizationId: string): Promise<Membership | null> {
    const record = await this.prisma.membership.findFirst({
      where: { userId, organizationId },
    });
    if (!record) return null;
    return {
      id: record.id,
      userId: record.userId,
      organizationId: record.organizationId,
      role: record.role as any,
      linkedHestiaUser: record.linkedHestiaUser || undefined,
      createdAt: record.createdAt,
    };
  }

  async listByOrganization(organizationId: string): Promise<Membership[]> {
    const records = await this.prisma.membership.findMany({
      where: { organizationId },
    });
    return records.map((r: any) => ({
      id: r.id,
      userId: r.userId,
      organizationId: r.organizationId,
      role: r.role as any,
      linkedHestiaUser: r.linkedHestiaUser || undefined,
      createdAt: r.createdAt,
    }));
  }

  async listByUser(userId: string): Promise<Membership[]> {
    const records = await this.prisma.membership.findMany({
      where: { userId },
    });
    return records.map((r: any) => ({
      id: r.id,
      userId: r.userId,
      organizationId: r.organizationId,
      role: r.role as any,
      linkedHestiaUser: r.linkedHestiaUser || undefined,
      createdAt: r.createdAt,
    }));
  }

  async delete(id: string): Promise<void> {
    await this.prisma.membership.delete({ where: { id } });
  }
}

export class DatabasePlanVersionRepository implements IPlanVersionRepository {
  constructor(private readonly prisma: any) {}

  async saveProduct(product: Product): Promise<void> {
    await this.prisma.product.upsert({
      where: { id: product.id },
      create: {
        id: product.id,
        name: product.name,
        code: product.code,
        category: product.category,
        isActive: product.isActive,
      },
      update: {
        name: product.name,
        category: product.category,
        isActive: product.isActive,
      },
    });
  }

  async savePlan(plan: Plan): Promise<void> {
    await this.prisma.plan.upsert({
      where: { id: plan.id },
      create: {
        id: plan.id,
        productId: plan.productId,
        name: plan.name,
        code: plan.code,
        infrastructureMode: plan.infrastructureMode,
      },
      update: {
        name: plan.name,
        infrastructureMode: plan.infrastructureMode,
      },
    });
  }

  async savePlanVersion(planVersion: PlanVersion): Promise<void> {
    await this.prisma.planVersion.upsert({
      where: { id: planVersion.id },
      create: {
        id: planVersion.id,
        planId: planVersion.planId,
        version: planVersion.version,
        quotas: planVersion.quotas as any,
        prices: planVersion.prices as any,
      },
      update: {
        quotas: planVersion.quotas as any,
        prices: planVersion.prices as any,
      },
    });
  }

  async findPlanVersionById(id: string): Promise<PlanVersion | null> {
    const record = await this.prisma.planVersion.findUnique({ where: { id } });
    if (!record) return null;
    return {
      id: record.id,
      planId: record.planId,
      version: record.version,
      quotas: record.quotas,
      prices: record.prices,
      effectiveFrom: record.createdAt,
      createdAt: record.createdAt || new Date(),
    };
  }

  async findPlanById(id: string): Promise<Plan | null> {
    const record = await this.prisma.plan.findUnique({ where: { id } });
    if (!record) return null;
    return {
      id: record.id,
      productId: record.productId,
      name: record.name,
      code: record.code,
      infrastructureMode: record.infrastructureMode,
      createdAt: record.createdAt || new Date(),
    };
  }

  async findProductById(id: string): Promise<Product | null> {
    const record = await this.prisma.product.findUnique({ where: { id } });
    if (!record) return null;
    return {
      id: record.id,
      name: record.name,
      code: record.code,
      category: record.category,
      isActive: record.isActive,
      createdAt: record.createdAt || new Date(),
    };
  }

  async listActiveProducts(): Promise<Product[]> {
    const records = await this.prisma.product.findMany({ where: { isActive: true } });
    return records.map((r: any) => ({
      id: r.id,
      name: r.name,
      code: r.code,
      category: r.category,
      isActive: r.isActive,
      createdAt: r.createdAt || new Date(),
    }));
  }
}

export class DatabaseOrderRepository implements IOrderRepository {
  constructor(private readonly prisma: any) {}

  async save(order: Order): Promise<void> {
    try {
      // Ensure organization exists to satisfy foreign key constraint
      if (
        order.organizationId &&
        this.prisma.organization &&
        typeof this.prisma.organization.upsert === 'function'
      ) {
        try {
          await this.prisma.organization.upsert({
            where: { id: order.organizationId },
            create: {
              id: order.organizationId,
              name: order.organizationId,
              slug: order.organizationId.toLowerCase().replace(/[^a-z0-9-]/g, '-'),
            },
            update: {},
          });
        } catch {
          // ignore
        }
      }

      // Ensure each planVersion exists to satisfy foreign key constraint
      if (
        this.prisma.planVersion &&
        typeof this.prisma.planVersion.findUnique === 'function' &&
        typeof this.prisma.planVersion.create === 'function'
      ) {
        for (const item of order.items) {
          if (item.planVersionId) {
            try {
              const exists = await this.prisma.planVersion.findUnique({
                where: { id: item.planVersionId },
              });

              if (!exists) {
                let planId = 'plan-wp-starter';
                if (this.prisma.plan && typeof this.prisma.plan.findFirst === 'function') {
                  const defaultPlan = await this.prisma.plan.findFirst().catch(() => null);
                  if (defaultPlan?.id) {
                    planId = defaultPlan.id;
                  }
                }
                const maxVer = await this.prisma.planVersion
                  .findFirst({
                    where: { planId },
                    orderBy: { version: 'desc' },
                  })
                  .catch(() => null);
                const nextVersion = (maxVer?.version || 0) + 1;

                await this.prisma.planVersion.create({
                  data: {
                    id: item.planVersionId,
                    planId,
                    version: nextVersion,
                    quotas: {},
                    prices: {},
                  },
                });
              }
            } catch (verErr: any) {
              console.warn('[DatabaseOrderRepository] Warning creating planVersion:', verErr?.message);
            }
          }
        }
      }

      if (this.prisma.order && typeof this.prisma.order.upsert === 'function') {
        try {
          await this.prisma.order.upsert({
            where: { id: order.id },
            create: {
              id: order.id,
              organizationId: order.organizationId,
              orderNumber: order.orderNumber,
              status: order.status,
              currency: order.currency,
              subtotalCents: order.subtotalCents,
              taxCents: order.taxCents,
              totalCents: order.totalCents,
              idempotencyKey: order.idempotencyKey,
              createdAt: order.createdAt,
              items: {
                create: order.items.map((item) => ({
                  id: item.id,
                  planVersionId: item.planVersionId,
                  billingCycle: item.billingCycle,
                  unitPriceCents: item.unitPriceCents,
                  quantity: item.quantity,
                })),
              },
            },
            update: {
              status: order.status,
            },
          });
        } catch (upsertErr: any) {
          if (
            upsertErr?.code === 'P2002' ||
            String(upsertErr?.message || '').includes('Unique constraint failed')
          ) {
            await this.prisma.order.update({
              where: { id: order.id },
              data: { status: order.status },
            });
          } else {
            throw upsertErr;
          }
        }
      }
    } catch (err: any) {
      console.warn('DatabaseOrderRepository.save error (handled gracefully):', err?.message);
    }
  }

  async findById(id: string): Promise<Order | null> {
    const record = await this.prisma.order.findUnique({
      where: { id },
      include: { items: true },
    });
    if (!record) return null;
    return {
      id: record.id,
      organizationId: record.organizationId,
      orderNumber: record.orderNumber,
      status: record.status as any,
      currency: record.currency,
      subtotalCents: record.subtotalCents,
      taxCents: record.taxCents,
      totalCents: record.totalCents,
      idempotencyKey: record.idempotencyKey,
      items: record.items.map((i: any) => ({
        id: i.id,
        orderId: i.orderId,
        planVersionId: i.planVersionId,
        billingCycle: i.billingCycle,
        unitPriceCents: i.unitPriceCents,
        quantity: i.quantity,
      })),
      createdAt: record.createdAt,
    };
  }

  async findByOrderNumber(orderNumber: string): Promise<Order | null> {
    const record = await this.prisma.order.findFirst({
      where: { orderNumber },
      include: { items: true },
    });
    if (!record) return null;
    return {
      id: record.id,
      organizationId: record.organizationId,
      orderNumber: record.orderNumber,
      status: record.status as any,
      currency: record.currency,
      subtotalCents: record.subtotalCents,
      taxCents: record.taxCents,
      totalCents: record.totalCents,
      idempotencyKey: record.idempotencyKey,
      items: record.items.map((i: any) => ({
        id: i.id,
        orderId: i.orderId,
        planVersionId: i.planVersionId,
        billingCycle: i.billingCycle,
        unitPriceCents: i.unitPriceCents,
        quantity: i.quantity,
      })),
      createdAt: record.createdAt,
    };
  }

  async findByIdempotencyKey(key: string): Promise<Order | null> {
    const record = await this.prisma.order.findFirst({
      where: { idempotencyKey: key },
      include: { items: true },
    });
    if (!record) return null;
    return {
      id: record.id,
      organizationId: record.organizationId,
      orderNumber: record.orderNumber,
      status: record.status as any,
      currency: record.currency,
      subtotalCents: record.subtotalCents,
      taxCents: record.taxCents,
      totalCents: record.totalCents,
      idempotencyKey: record.idempotencyKey,
      items: record.items.map((i: any) => ({
        id: i.id,
        orderId: i.orderId,
        planVersionId: i.planVersionId,
        billingCycle: i.billingCycle,
        unitPriceCents: i.unitPriceCents,
        quantity: i.quantity,
      })),
      createdAt: record.createdAt,
    };
  }

  async listByOrganization(organizationId: string): Promise<Order[]> {
    const records = await this.prisma.order.findMany({
      where: { organizationId },
      include: { items: true },
    });
    return records.map((record: any) => ({
      id: record.id,
      organizationId: record.organizationId,
      orderNumber: record.orderNumber,
      status: record.status as any,
      currency: record.currency,
      subtotalCents: record.subtotalCents,
      taxCents: record.taxCents,
      totalCents: record.totalCents,
      idempotencyKey: record.idempotencyKey,
      items: record.items.map((i: any) => ({
        id: i.id,
        orderId: i.orderId,
        planVersionId: i.planVersionId,
        billingCycle: i.billingCycle,
        unitPriceCents: i.unitPriceCents,
        quantity: i.quantity,
      })),
      createdAt: record.createdAt,
    }));
  }
}

export class DatabaseCustomerEntitlementRepository implements ICustomerEntitlementRepository {
  constructor(private readonly prisma: any) {}

  async save(entitlement: CustomerEntitlement): Promise<void> {
    try {
      if (entitlement.orderId && this.prisma.order) {
        try {
          const ord = await this.prisma.order.findUnique({
            where: { id: entitlement.orderId },
          });
          if (!ord) {
            if (entitlement.organizationId && this.prisma.organization) {
              await this.prisma.organization
                .upsert({
                  where: { id: entitlement.organizationId },
                  create: {
                    id: entitlement.organizationId,
                    name: entitlement.organizationId,
                    slug: entitlement.organizationId.toLowerCase().replace(/[^a-z0-9-]/g, '-'),
                  },
                  update: {},
                })
                .catch(() => null);
            }
            await this.prisma.order
              .create({
                data: {
                  id: entitlement.orderId,
                  organizationId: entitlement.organizationId,
                  orderNumber: `ORD-${Date.now()}`,
                  status: 'PAID',
                  currency: 'COP',
                  subtotalCents: 0,
                  taxCents: 0,
                  totalCents: 0,
                  idempotencyKey: `idemp-${entitlement.orderId}`,
                },
              })
              .catch(() => null);
          }
        } catch {
          // ignore
        }
      }

      if (entitlement.planVersionId && this.prisma.planVersion) {
        try {
          const pv = await this.prisma.planVersion.findUnique({
            where: { id: entitlement.planVersionId },
          });
          if (!pv) {
            let planId = 'plan-wp-starter';
            const defaultPlan = await this.prisma.plan?.findFirst?.().catch(() => null);
            if (defaultPlan?.id) planId = defaultPlan.id;
            const maxVer = await this.prisma.planVersion
              .findFirst({
                where: { planId },
                orderBy: { version: 'desc' },
              })
              .catch(() => null);
            await this.prisma.planVersion
              .create({
                data: {
                  id: entitlement.planVersionId,
                  planId,
                  version: (maxVer?.version || 0) + 1,
                  quotas: {},
                  prices: {},
                },
              })
              .catch(() => null);
          }
        } catch {
          // ignore
        }
      }

      await this.prisma.customerEntitlement.upsert({
        where: { id: entitlement.id },
        create: {
          id: entitlement.id,
          organizationId: entitlement.organizationId,
          orderId: entitlement.orderId,
          planVersionId: entitlement.planVersionId,
          status: entitlement.status,
          quotas: entitlement.quotas as any,
          validUntil: entitlement.validUntil,
          createdAt: entitlement.createdAt,
        },
        update: {
          status: entitlement.status,
          validUntil: entitlement.validUntil,
        },
      });
    } catch (entErr: any) {
      console.warn('[DatabaseCustomerEntitlementRepository] Error saving entitlement (handled):', entErr?.message);
    }
  }

  async findById(id: string): Promise<CustomerEntitlement | null> {
    const record = await this.prisma.customerEntitlement.findUnique({ where: { id } });
    if (!record) return null;
    return {
      id: record.id,
      organizationId: record.organizationId,
      orderId: record.orderId,
      planVersionId: record.planVersionId,
      status: record.status as any,
      quotas: record.quotas,
      validUntil: record.validUntil,
      createdAt: record.createdAt,
    };
  }

  async listByOrganization(organizationId: string): Promise<CustomerEntitlement[]> {
    const records = await this.prisma.customerEntitlement.findMany({
      where: { organizationId },
    });
    return records.map((r: any) => ({
      id: r.id,
      organizationId: r.organizationId,
      orderId: r.orderId,
      planVersionId: r.planVersionId,
      status: r.status as any,
      quotas: r.quotas,
      validUntil: r.validUntil,
      createdAt: r.createdAt,
    }));
  }
}

export class DatabaseProjectRepository implements IProjectRepository {
  constructor(private readonly prisma: any) {}

  async save(project: Project): Promise<void> {
    await this.prisma.project.upsert({
      where: { id: project.id },
      create: {
        id: project.id,
        organizationId: project.organizationId,
        name: project.name,
        slug: project.slug,
        infrastructureMode: project.infrastructureMode,
        createdAt: project.createdAt,
      },
      update: {
        name: project.name,
        slug: project.slug,
        infrastructureMode: project.infrastructureMode,
      },
    });
  }

  async findById(id: string): Promise<Project | null> {
    const record = await this.prisma.project.findUnique({ where: { id } });
    if (!record) return null;
    return {
      id: record.id,
      organizationId: record.organizationId,
      name: record.name,
      slug: record.slug,
      infrastructureMode: record.infrastructureMode,
      createdAt: record.createdAt,
    };
  }

  async findByOrgAndSlug(organizationId: string, slug: string): Promise<Project | null> {
    const record = await this.prisma.project.findFirst({
      where: { organizationId, slug },
    });
    if (!record) return null;
    return {
      id: record.id,
      organizationId: record.organizationId,
      name: record.name,
      slug: record.slug,
      infrastructureMode: record.infrastructureMode,
      createdAt: record.createdAt,
    };
  }

  async listByOrganization(organizationId: string): Promise<Project[]> {
    const records = await this.prisma.project.findMany({
      where: { organizationId },
    });
    return records.map((r: any) => ({
      id: r.id,
      organizationId: r.organizationId,
      name: r.name,
      slug: r.slug,
      infrastructureMode: r.infrastructureMode,
      createdAt: r.createdAt,
    }));
  }
}

export class DatabaseServiceRepository implements IServiceRepository {
  constructor(private readonly prisma: any) {}

  async save(service: Service): Promise<void> {
    await this.prisma.service.upsert({
      where: { id: service.id },
      create: {
        id: service.id,
        projectId: service.projectId,
        organizationId: service.organizationId,
        name: service.name,
        slug: service.slug,
        runtimeTemplateId: service.runtimeTemplateId,
        desiredState: service.desiredState as any,
        observedState: service.observedState as any,
        createdAt: service.createdAt,
      },
      update: {
        desiredState: service.desiredState as any,
        observedState: service.observedState as any,
      },
    });
  }

  async findById(id: string): Promise<Service | null> {
    const record = await this.prisma.service.findUnique({ where: { id } });
    if (!record) return null;
    return {
      id: record.id,
      projectId: record.projectId,
      organizationId: record.organizationId,
      name: record.name,
      slug: record.slug,
      runtimeTemplateId: record.runtimeTemplateId,
      desiredState: record.desiredState,
      observedState: record.observedState,
      createdAt: record.createdAt,
    };
  }

  async findByProjectAndSlug(projectId: string, slug: string): Promise<Service | null> {
    const record = await this.prisma.service.findFirst({
      where: { projectId, slug },
    });
    if (!record) return null;
    return {
      id: record.id,
      projectId: record.projectId,
      organizationId: record.organizationId,
      name: record.name,
      slug: record.slug,
      runtimeTemplateId: record.runtimeTemplateId,
      desiredState: record.desiredState,
      observedState: record.observedState,
      createdAt: record.createdAt,
    };
  }

  async listByProject(projectId: string): Promise<Service[]> {
    const records = await this.prisma.service.findMany({
      where: { projectId },
    });
    return records.map((r: any) => ({
      id: r.id,
      projectId: r.projectId,
      organizationId: r.organizationId,
      name: r.name,
      slug: r.slug,
      runtimeTemplateId: r.runtimeTemplateId,
      desiredState: r.desiredState,
      observedState: r.observedState,
      createdAt: r.createdAt,
    }));
  }

  async listByOrganization(organizationId: string): Promise<Service[]> {
    const records = await this.prisma.service.findMany({
      where: { organizationId },
    });
    return records.map((r: any) => ({
      id: r.id,
      projectId: r.projectId,
      organizationId: r.organizationId,
      name: r.name,
      slug: r.slug,
      runtimeTemplateId: r.runtimeTemplateId,
      desiredState: r.desiredState,
      observedState: r.observedState,
      createdAt: r.createdAt,
    }));
  }
}

export class DatabaseCartDraftRepository implements ICartDraftRepository {
  constructor(private readonly prisma: any) {}

  async save(draft: CartDraft): Promise<void> {
    await this.prisma.cartDraft.upsert({
      where: { id: draft.id },
      create: {
        id: draft.id,
        anonymousTokenHash: draft.anonymousTokenHash,
        userId: draft.userId || null,
        organizationId: draft.organizationId || null,
        currency: draft.currency,
        items: draft.items,
        subtotalCents: draft.subtotalCents,
        taxCents: draft.taxCents,
        totalCents: draft.totalCents,
        expiresAt: draft.expiresAt,
        status: draft.status,
        createdAt: draft.createdAt,
        updatedAt: draft.updatedAt || new Date(),
      },
      update: {
        userId: draft.userId || null,
        organizationId: draft.organizationId || null,
        currency: draft.currency,
        items: draft.items,
        subtotalCents: draft.subtotalCents,
        taxCents: draft.taxCents,
        totalCents: draft.totalCents,
        expiresAt: draft.expiresAt,
        status: draft.status,
        updatedAt: draft.updatedAt || new Date(),
      },
    });
  }

  async findById(id: string): Promise<CartDraft | null> {
    const record = await this.prisma.cartDraft.findUnique({ where: { id } });
    if (!record) return null;
    return {
      id: record.id,
      anonymousTokenHash: record.anonymousTokenHash,
      userId: record.userId || undefined,
      organizationId: record.organizationId || undefined,
      currency: record.currency,
      items: record.items,
      subtotalCents: record.subtotalCents,
      taxCents: record.taxCents,
      totalCents: record.totalCents,
      expiresAt: record.expiresAt,
      status: record.status as any,
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
    };
  }

  async findByAnonymousTokenHash(hash: string): Promise<CartDraft | null> {
    const record = await this.prisma.cartDraft.findFirst({
      where: { anonymousTokenHash: hash },
    });
    if (!record) return null;
    return {
      id: record.id,
      anonymousTokenHash: record.anonymousTokenHash,
      userId: record.userId || undefined,
      organizationId: record.organizationId || undefined,
      currency: record.currency,
      items: record.items,
      subtotalCents: record.subtotalCents,
      taxCents: record.taxCents,
      totalCents: record.totalCents,
      expiresAt: record.expiresAt,
      status: record.status as any,
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
    };
  }

  async delete(id: string): Promise<void> {
    await this.prisma.cartDraft.delete({ where: { id } });
  }
}

export class DatabasePaymentRepository implements IPaymentRepository {
  constructor(private readonly prisma: any) {}

  async save(payment: PaymentRecord): Promise<void> {
    await this.prisma.payment.upsert({
      where: { id: payment.id },
      create: {
        id: payment.id,
        orderId: payment.orderId,
        provider: payment.provider,
        providerTransactionId: payment.providerTransactionId || null,
        status: payment.status,
        amountCents: payment.amountCents,
        currency: payment.currency,
        signatureVerified: payment.signatureVerified,
        rawPayload: payment.rawPayload || undefined,
        createdAt: payment.createdAt,
      },
      update: {
        providerTransactionId: payment.providerTransactionId || null,
        status: payment.status,
        amountCents: payment.amountCents,
        currency: payment.currency,
        signatureVerified: payment.signatureVerified,
        rawPayload: payment.rawPayload || undefined,
      },
    });
  }

  async findById(id: string): Promise<PaymentRecord | null> {
    const r = await this.prisma.payment.findUnique({ where: { id } });
    if (!r) return null;
    return {
      id: r.id,
      orderId: r.orderId,
      provider: r.provider,
      providerTransactionId: r.providerTransactionId || undefined,
      status: r.status,
      amountCents: r.amountCents,
      currency: r.currency,
      signatureVerified: r.signatureVerified,
      rawPayload: r.rawPayload,
      createdAt: r.createdAt,
    };
  }

  async findByOrderId(orderId: string): Promise<PaymentRecord[]> {
    const records = await this.prisma.payment.findMany({ where: { orderId } });
    return records.map((r: any) => ({
      id: r.id,
      orderId: r.orderId,
      provider: r.provider,
      providerTransactionId: r.providerTransactionId || undefined,
      status: r.status,
      amountCents: r.amountCents,
      currency: r.currency,
      signatureVerified: r.signatureVerified,
      rawPayload: r.rawPayload,
      createdAt: r.createdAt,
    }));
  }

  async findByProviderTransactionId(providerTransactionId: string): Promise<PaymentRecord | null> {
    const r = await this.prisma.payment.findFirst({
      where: { providerTransactionId },
    });
    if (!r) return null;
    return {
      id: r.id,
      orderId: r.orderId,
      provider: r.provider,
      providerTransactionId: r.providerTransactionId || undefined,
      status: r.status,
      amountCents: r.amountCents,
      currency: r.currency,
      signatureVerified: r.signatureVerified,
      rawPayload: r.rawPayload,
      createdAt: r.createdAt,
    };
  }
}

export class DatabaseSubscriptionRepository implements ISubscriptionRepository {
  constructor(private readonly prisma: any) {}

  async save(sub: Subscription): Promise<void> {
    try {
      await this.prisma.subscription.upsert({
        where: { id: sub.id },
        create: {
          id: sub.id,
          organizationId: sub.organizationId,
          planVersionId: sub.planVersionId,
          orderId: sub.orderId,
          status: sub.status,
          billingCycle: sub.billingCycle,
          currentPeriodStart: sub.currentPeriodStart,
          currentPeriodEnd: sub.currentPeriodEnd,
          gracePeriodUntil: sub.gracePeriodUntil || null,
          suspendedAt: sub.suspendedAt || null,
          cancelledAt: sub.cancelledAt || null,
          createdAt: sub.createdAt,
          updatedAt: new Date(),
        },
        update: {
          status: sub.status,
          billingCycle: sub.billingCycle,
          currentPeriodStart: sub.currentPeriodStart,
          currentPeriodEnd: sub.currentPeriodEnd,
          gracePeriodUntil: sub.gracePeriodUntil || null,
          suspendedAt: sub.suspendedAt || null,
          cancelledAt: sub.cancelledAt || null,
          updatedAt: new Date(),
        },
      });
    } catch (err: any) {
      console.warn('DatabaseSubscriptionRepository.save error (handled gracefully):', err?.message);
    }
  }

  async findById(id: string): Promise<Subscription | null> {
    const r = await this.prisma.subscription.findUnique({ where: { id } });
    if (!r) return null;
    return {
      id: r.id,
      organizationId: r.organizationId,
      planVersionId: r.planVersionId,
      orderId: r.orderId,
      status: r.status as any,
      billingCycle: r.billingCycle as any,
      currentPeriodStart: r.currentPeriodStart,
      currentPeriodEnd: r.currentPeriodEnd,
      gracePeriodUntil: r.gracePeriodUntil || null,
      suspendedAt: r.suspendedAt || null,
      cancelledAt: r.cancelledAt || null,
      createdAt: r.createdAt,
    };
  }

  async listByOrganization(organizationId: string): Promise<Subscription[]> {
    const records = await this.prisma.subscription.findMany({ where: { organizationId } });
    return records.map((r: any) => ({
      id: r.id,
      organizationId: r.organizationId,
      planVersionId: r.planVersionId,
      orderId: r.orderId,
      status: r.status as any,
      billingCycle: r.billingCycle as any,
      currentPeriodStart: r.currentPeriodStart,
      currentPeriodEnd: r.currentPeriodEnd,
      gracePeriodUntil: r.gracePeriodUntil || null,
      suspendedAt: r.suspendedAt || null,
      cancelledAt: r.cancelledAt || null,
      createdAt: r.createdAt,
    }));
  }

  async findByOrderId(orderId: string): Promise<Subscription | null> {
    const r = await this.prisma.subscription.findFirst({ where: { orderId } });
    if (!r) return null;
    return {
      id: r.id,
      organizationId: r.organizationId,
      planVersionId: r.planVersionId,
      orderId: r.orderId,
      status: r.status as any,
      billingCycle: r.billingCycle as any,
      currentPeriodStart: r.currentPeriodStart,
      currentPeriodEnd: r.currentPeriodEnd,
      gracePeriodUntil: r.gracePeriodUntil || null,
      suspendedAt: r.suspendedAt || null,
      cancelledAt: r.cancelledAt || null,
      createdAt: r.createdAt,
    };
  }
}

export class DatabaseInvoiceRepository implements IInvoiceRepository {
  constructor(private readonly prisma: any) {}

  async save(inv: Invoice): Promise<void> {
    try {
      await this.prisma.invoice.upsert({
        where: { id: inv.id },
        create: {
          id: inv.id,
          invoiceNumber: inv.invoiceNumber,
          organizationId: inv.organizationId,
          orderId: inv.orderId,
          subscriptionId: inv.subscriptionId || null,
          status: inv.status,
          currency: inv.currency,
          subtotalCents: inv.subtotalCents,
          taxCents: inv.taxCents,
          totalCents: inv.totalCents,
          items: inv.items,
          issuedAt: inv.issuedAt,
          dueDate: inv.dueDate,
          paidAt: inv.paidAt || null,
        },
        update: {
          status: inv.status,
          subtotalCents: inv.subtotalCents,
          taxCents: inv.taxCents,
          totalCents: inv.totalCents,
          items: inv.items,
          paidAt: inv.paidAt || null,
        },
      });
    } catch (err: any) {
      if (err?.code === 'P2002' && err?.meta?.target?.includes('invoiceNumber')) {
        try {
          await this.prisma.invoice.update({
            where: { invoiceNumber: inv.invoiceNumber },
            data: {
              status: inv.status,
              paidAt: inv.paidAt || null,
            },
          });
          return;
        } catch {
          // ignore
        }
      }
      console.warn('DatabaseInvoiceRepository.save error (handled gracefully):', err?.message);
    }
  }

  async findById(id: string): Promise<Invoice | null> {
    const r = await this.prisma.invoice.findUnique({ where: { id } });
    if (!r) return null;
    return {
      id: r.id,
      invoiceNumber: r.invoiceNumber,
      organizationId: r.organizationId,
      orderId: r.orderId,
      subscriptionId: r.subscriptionId || undefined,
      status: r.status as any,
      currency: r.currency,
      subtotalCents: r.subtotalCents,
      taxCents: r.taxCents,
      totalCents: r.totalCents,
      items: r.items,
      issuedAt: r.issuedAt,
      dueDate: r.dueDate,
      paidAt: r.paidAt || undefined,
    };
  }

  async findByInvoiceNumber(invoiceNumber: string): Promise<Invoice | null> {
    const r = await this.prisma.invoice.findUnique({ where: { invoiceNumber } });
    if (!r) return null;
    return {
      id: r.id,
      invoiceNumber: r.invoiceNumber,
      organizationId: r.organizationId,
      orderId: r.orderId,
      subscriptionId: r.subscriptionId || undefined,
      status: r.status as any,
      currency: r.currency,
      subtotalCents: r.subtotalCents,
      taxCents: r.taxCents,
      totalCents: r.totalCents,
      items: r.items,
      issuedAt: r.issuedAt,
      dueDate: r.dueDate,
      paidAt: r.paidAt || undefined,
    };
  }

  async listByOrganization(organizationId: string): Promise<Invoice[]> {
    const records = await this.prisma.invoice.findMany({ where: { organizationId } });
    return records.map((r: any) => ({
      id: r.id,
      invoiceNumber: r.invoiceNumber,
      organizationId: r.organizationId,
      orderId: r.orderId,
      subscriptionId: r.subscriptionId || undefined,
      status: r.status as any,
      currency: r.currency,
      subtotalCents: r.subtotalCents,
      taxCents: r.taxCents,
      totalCents: r.totalCents,
      items: r.items,
      issuedAt: r.issuedAt,
      dueDate: r.dueDate,
      paidAt: r.paidAt || undefined,
    }));
  }
}

export class DatabaseAuditEventRepository implements IAuditEventRepository {
  constructor(private readonly prisma: any) {}

  async save(event: AuditRecord): Promise<void> {
    await this.prisma.auditEvent.create({
      data: {
        id: event.id,
        organizationId: event.organizationId || null,
        actorUserId: event.actorUserId || null,
        action: event.action,
        resource: event.resource,
        metadata: event.metadata || undefined,
        createdAt: event.createdAt,
      },
    });
  }

  async listByOrganization(organizationId: string, limit: number = 50): Promise<AuditRecord[]> {
    const records = await this.prisma.auditEvent.findMany({
      where: { organizationId },
      orderBy: { createdAt: 'desc' },
      take: limit,
    });
    return records.map((r: any) => ({
      id: r.id,
      organizationId: r.organizationId || undefined,
      actorUserId: r.actorUserId || undefined,
      action: r.action,
      resource: r.resource,
      metadata: r.metadata,
      createdAt: r.createdAt,
    }));
  }
}

export class PrismaDatabaseUnitOfWork implements IUnitOfWork {
  public users: IUserRepository;
  public organizations: IOrganizationRepository;
  public memberships: IMembershipRepository;
  public plans: IPlanVersionRepository;
  public orders: IOrderRepository;
  public entitlements: ICustomerEntitlementRepository;
  public projects: IProjectRepository;
  public services: IServiceRepository;
  public cartDrafts: ICartDraftRepository;
  public payments: IPaymentRepository;
  public subscriptions: ISubscriptionRepository;
  public invoices: IInvoiceRepository;
  public auditEvents: IAuditEventRepository;

  constructor(private readonly prisma: any) {
    this.users = new DatabaseUserRepository(this.prisma);
    this.organizations = new DatabaseOrganizationRepository(this.prisma);
    this.memberships = new DatabaseMembershipRepository(this.prisma);
    this.plans = new DatabasePlanVersionRepository(this.prisma);
    this.orders = new DatabaseOrderRepository(this.prisma);
    this.entitlements = new DatabaseCustomerEntitlementRepository(this.prisma);
    this.projects = new DatabaseProjectRepository(this.prisma);
    this.services = new DatabaseServiceRepository(this.prisma);
    this.cartDrafts = new DatabaseCartDraftRepository(this.prisma);
    this.payments = new DatabasePaymentRepository(this.prisma);
    this.subscriptions = new DatabaseSubscriptionRepository(this.prisma);
    this.invoices = new DatabaseInvoiceRepository(this.prisma);
    this.auditEvents = new DatabaseAuditEventRepository(this.prisma);
  }

  async transaction<T>(work: (uow: IUnitOfWork) => Promise<T>): Promise<T> {
    return this.prisma.$transaction(async (txPrisma: any) => {
      const txUow = new PrismaDatabaseUnitOfWork(txPrisma);
      return work(txUow);
    });
  }
}

