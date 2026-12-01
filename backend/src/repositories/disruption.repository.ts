import { prisma } from '../db/prisma.js';
import { getIsSimulatedFilter } from '../middleware/modeContext.js';

export const disruptionRepository = {
  async findMany(params: { status?: string; severity?: string; category?: string; search?: string; limit: number; offset: number }) {
    const where: Record<string, unknown> = {};
    const isSim = getIsSimulatedFilter();
    if (isSim !== undefined) where.isSimulated = isSim;
    if (params.status) where.status = params.status;
    if (params.severity) where.severity = params.severity;
    if (params.category) where.category = params.category;
    if (params.search) {
      where.OR = [
        { code: { contains: params.search } },
        { title: { contains: params.search } },
        { location: { contains: params.search } },
      ];
    }
    const [items, total] = await Promise.all([
      prisma.disruption.findMany({
        where,
        include: {
          rootAsset: { select: { id: true, code: true, type: true, status: true } },
          _count: { select: { impacts: true, workOrders: true, recoveryPlans: true } },
        },
        orderBy: [{ priority: 'asc' }, { detectedAt: 'desc' }],
        take: params.limit,
        skip: params.offset,
      }),
      prisma.disruption.count({ where }),
    ]);
    return { items, total };
  },

  findById(id: string) {
    return prisma.disruption.findUnique({
      where: { id },
      include: {
        rootAsset: true,
        impacts: { include: { flight: true, train: true } },
        workOrders: { include: { asset: true } },
        recoveryPlans: { include: { options: true, decisions: true } },
        agentRuns: { orderBy: { startedAt: 'asc' } },
      },
    });
  },

  create(data: Parameters<typeof prisma.disruption.create>[0]['data']) {
    return prisma.disruption.create({ data, include: { rootAsset: true } });
  },

  update(id: string, data: Parameters<typeof prisma.disruption.update>[0]['data']) {
    return prisma.disruption.update({ where: { id }, data, include: { rootAsset: true } });
  },
};

export const recoveryPlanRepository = {
  async findMany(params: { status?: string; disruptionId?: string; limit: number; offset: number }) {
    const where: Record<string, unknown> = {};
    const isSim = getIsSimulatedFilter();
    if (isSim !== undefined) where.isSimulated = isSim;
    if (params.status) where.status = params.status;
    if (params.disruptionId) where.disruptionId = params.disruptionId;
    const [items, total] = await Promise.all([
      prisma.recoveryPlan.findMany({
        where,
        include: {
          disruption: { select: { id: true, code: true, title: true, severity: true } },
          options: true,
          decisions: true,
        },
        orderBy: { createdAt: 'desc' },
        take: params.limit,
        skip: params.offset,
      }),
      prisma.recoveryPlan.count({ where }),
    ]);
    return { items, total };
  },

  findById(id: string) {
    return prisma.recoveryPlan.findUnique({
      where: { id },
      include: { disruption: true, options: true, decisions: true },
    });
  },

  create(data: Parameters<typeof prisma.recoveryPlan.create>[0]['data']) {
    return prisma.recoveryPlan.create({ data, include: { disruption: true, options: true } });
  },

  update(id: string, data: Parameters<typeof prisma.recoveryPlan.update>[0]['data']) {
    return prisma.recoveryPlan.update({ where: { id }, data, include: { disruption: true, options: true } });
  },
};

export const notificationRepository = {
  async findMany(params: { status?: string; passengerId?: string; limit: number; offset: number }) {
    const where: Record<string, unknown> = {};
    if (params.status) where.status = params.status;
    if (params.passengerId) where.passengerId = params.passengerId;
    const [items, total] = await Promise.all([
      prisma.notification.findMany({
        where,
        include: {
          passenger: { select: { id: true, fullName: true, email: true } },
          booking: { select: { id: true, pnr: true } },
          disruption: { select: { id: true, code: true, title: true } },
        },
        orderBy: { createdAt: 'desc' },
        take: params.limit,
        skip: params.offset,
      }),
      prisma.notification.count({ where }),
    ]);
    return { items, total };
  },

  findById(id: string) {
    return prisma.notification.findUnique({
      where: { id },
      include: { passenger: true, booking: true, disruption: true },
    });
  },

  create(data: Parameters<typeof prisma.notification.create>[0]['data']) {
    return prisma.notification.create({ data, include: { passenger: true } });
  },

  update(id: string, data: Parameters<typeof prisma.notification.update>[0]['data']) {
    return prisma.notification.update({ where: { id }, data, include: { passenger: true } });
  },
};

export const agentRunRepository = {
  async findMany(params: { disruptionId?: string; status?: string; limit: number; offset: number }) {
    const where: Record<string, unknown> = {};
    const isSim = getIsSimulatedFilter();
    if (isSim !== undefined) where.isSimulated = isSim;
    if (params.disruptionId) where.disruptionId = params.disruptionId;
    if (params.status) where.status = params.status;
    const [items, total] = await Promise.all([
      prisma.agentRun.findMany({
        where,
        include: { disruption: { select: { id: true, code: true, title: true } } },
        orderBy: { startedAt: 'asc' },
        take: params.limit,
        skip: params.offset,
      }),
      prisma.agentRun.count({ where }),
    ]);
    return { items, total };
  },

  findById(id: string) {
    return prisma.agentRun.findUnique({ where: { id }, include: { disruption: true } });
  },

  create(data: Parameters<typeof prisma.agentRun.create>[0]['data']) {
    return prisma.agentRun.create({ data });
  },
};
