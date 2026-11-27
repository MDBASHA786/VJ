import { prisma } from '../db/prisma.js';
import { getIsSimulatedFilter } from '../middleware/modeContext.js';

export const flightRepository = {
  async findMany(params: { status?: string; search?: string; limit: number; offset: number }) {
    const where: Record<string, unknown> = {};
    const isSim = getIsSimulatedFilter();
    if (isSim !== undefined) where.isSimulated = isSim;
    if (params.status) where.status = params.status;
    if (params.search) {
      where.OR = [
        { flightNumber: { contains: params.search } },
        { origin: { contains: params.search } },
        { destination: { contains: params.search } },
        { airline: { contains: params.search } },
      ];
    }
    const [items, total] = await Promise.all([
      prisma.flight.findMany({
        where,
        include: { aircraftAsset: true, gateAsset: true, _count: { select: { bookings: true, crewMembers: true } } },
        orderBy: { scheduledDep: 'asc' },
        take: params.limit,
        skip: params.offset,
      }),
      prisma.flight.count({ where }),
    ]);
    return { items, total };
  },

  findById(id: string) {
    return prisma.flight.findUnique({
      where: { id },
      include: { aircraftAsset: true, gateAsset: true, crewMembers: true, bookings: { include: { passenger: true } } },
    });
  },

  create(data: Parameters<typeof prisma.flight.create>[0]['data']) {
    return prisma.flight.create({ data, include: { aircraftAsset: true, gateAsset: true } });
  },

  update(id: string, data: Parameters<typeof prisma.flight.update>[0]['data']) {
    return prisma.flight.update({ where: { id }, data, include: { aircraftAsset: true, gateAsset: true } });
  },
};

export const trainRepository = {
  async findMany(params: { status?: string; search?: string; limit: number; offset: number }) {
    const where: Record<string, unknown> = {};
    const isSim = getIsSimulatedFilter();
    if (isSim !== undefined) where.isSimulated = isSim;
    if (params.status) where.status = params.status;
    if (params.search) {
      where.OR = [
        { trainNumber: { contains: params.search } },
        { line: { contains: params.search } },
        { originStation: { contains: params.search } },
        { destStation: { contains: params.search } },
      ];
    }
    const [items, total] = await Promise.all([
      prisma.train.findMany({
        where,
        include: { trainsetAsset: true, trackAsset: true, _count: { select: { bookings: true, crewMembers: true } } },
        orderBy: { scheduledDep: 'asc' },
        take: params.limit,
        skip: params.offset,
      }),
      prisma.train.count({ where }),
    ]);
    return { items, total };
  },

  findById(id: string) {
    return prisma.train.findUnique({
      where: { id },
      include: { trainsetAsset: true, trackAsset: true, crewMembers: true, bookings: { include: { passenger: true } } },
    });
  },

  create(data: Parameters<typeof prisma.train.create>[0]['data']) {
    return prisma.train.create({ data, include: { trainsetAsset: true, trackAsset: true } });
  },

  update(id: string, data: Parameters<typeof prisma.train.update>[0]['data']) {
    return prisma.train.update({ where: { id }, data, include: { trainsetAsset: true, trackAsset: true } });
  },
};
