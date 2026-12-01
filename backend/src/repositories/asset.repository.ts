import { prisma } from '../db/prisma.js';
import { getIsSimulatedFilter } from '../middleware/modeContext.js';

export const assetRepository = {
  async findMany(params: { type?: string; status?: string; search?: string; limit: number; offset: number }) {
    const where: Record<string, unknown> = {};
    const isSim = getIsSimulatedFilter();
    if (isSim !== undefined) where.isSimulated = isSim;
    if (params.type) where.type = params.type;
    if (params.status) where.status = params.status;
    if (params.search) {
      where.OR = [
        { code: { contains: params.search } },
        { name: { contains: params.search } },
        { location: { contains: params.search } },
        { subtype: { contains: params.search } },
      ];
    }
    const [items, total] = await Promise.all([
      prisma.asset.findMany({
        where,
        include: { _count: { select: { workOrders: true, disruptions: true } } },
        orderBy: [{ status: 'asc' }, { code: 'asc' }],
        take: params.limit,
        skip: params.offset,
      }),
      prisma.asset.count({ where }),
    ]);
    return { items, total };
  },

  findById(id: string) {
    return prisma.asset.findUnique({
      where: { id },
      include: { workOrders: true, disruptions: true },
    });
  },

  create(data: Parameters<typeof prisma.asset.create>[0]['data']) {
    return prisma.asset.create({ data });
  },

  update(id: string, data: Parameters<typeof prisma.asset.update>[0]['data']) {
    return prisma.asset.update({ where: { id }, data });
  },
};

export const workOrderRepository = {
  async findMany(params: { status?: string; assetId?: string; limit: number; offset: number }) {
    const where: Record<string, unknown> = {};
    const isSim = getIsSimulatedFilter();
    if (isSim !== undefined) where.isSimulated = isSim;
    if (params.status) where.status = params.status;
    if (params.assetId) where.assetId = params.assetId;
    const [items, total] = await Promise.all([
      prisma.workOrder.findMany({
        where,
        include: {
          asset: { select: { id: true, code: true, type: true, location: true } },
          disruption: { select: { id: true, code: true, title: true } },
        },
        orderBy: { createdAt: 'desc' },
        take: params.limit,
        skip: params.offset,
      }),
      prisma.workOrder.count({ where }),
    ]);
    return { items, total };
  },

  findById(id: string) {
    return prisma.workOrder.findUnique({
      where: { id },
      include: { asset: true, disruption: true },
    });
  },

  create(data: Parameters<typeof prisma.workOrder.create>[0]['data']) {
    return prisma.workOrder.create({ data, include: { asset: true, disruption: true } });
  },

  update(id: string, data: Parameters<typeof prisma.workOrder.update>[0]['data']) {
    return prisma.workOrder.update({ where: { id }, data, include: { asset: true, disruption: true } });
  },
};
