import { prisma } from '../db/prisma.js';
import { getIsSimulatedFilter } from '../middleware/modeContext.js';

export const passengerRepository = {
  async findMany(params: { tier?: string; status?: string; search?: string; limit: number; offset: number }) {
    const where: Record<string, unknown> = {};
    const isSim = getIsSimulatedFilter();
    if (isSim !== undefined) where.isSimulated = isSim;
    if (params.tier) where.tier = params.tier;
    if (params.status) {
      where.bookings = { some: { status: params.status } };
    }
    if (params.search) {
      where.OR = [
        { fullName: { contains: params.search } },
        { email: { contains: params.search } },
        { bookings: { some: { pnr: { contains: params.search } } } },
      ];
    }
    const [items, total] = await Promise.all([
      prisma.passenger.findMany({
        where,
        include: {
          bookings: {
            include: {
              flight: { select: { id: true, flightNumber: true, origin: true, destination: true, status: true } },
              train: { select: { id: true, trainNumber: true, originStation: true, destStation: true, status: true } },
            },
          },
          notifications: { orderBy: { createdAt: 'desc' }, take: 3 },
        },
        orderBy: { createdAt: 'asc' },
        take: params.limit,
        skip: params.offset,
      }),
      prisma.passenger.count({ where }),
    ]);
    return { items, total };
  },

  findById(id: string) {
    return prisma.passenger.findUnique({
      where: { id },
      include: {
        bookings: { include: { flight: true, train: true, connectionBooking: true } },
        notifications: { orderBy: { createdAt: 'desc' } },
      },
    });
  },

  create(data: Parameters<typeof prisma.passenger.create>[0]['data']) {
    return prisma.passenger.create({ data });
  },

  update(id: string, data: Parameters<typeof prisma.passenger.update>[0]['data']) {
    return prisma.passenger.update({ where: { id }, data });
  },
};

export const bookingRepository = {
  async findMany(params: { status?: string; search?: string; limit: number; offset: number }) {
    const where: Record<string, unknown> = {};
    const isSim = getIsSimulatedFilter();
    if (isSim !== undefined) where.isSimulated = isSim;
    if (params.status) where.status = params.status;
    if (params.search) {
      where.OR = [
        { pnr: { contains: params.search } },
        { passenger: { fullName: { contains: params.search } } },
      ];
    }
    const [items, total] = await Promise.all([
      prisma.booking.findMany({
        where,
        include: { passenger: true, flight: true, train: true },
        orderBy: { createdAt: 'desc' },
        take: params.limit,
        skip: params.offset,
      }),
      prisma.booking.count({ where }),
    ]);
    return { items, total };
  },

  findById(id: string) {
    return prisma.booking.findUnique({
      where: { id },
      include: { passenger: true, flight: true, train: true, connectionBooking: true },
    });
  },

  create(data: Parameters<typeof prisma.booking.create>[0]['data']) {
    return prisma.booking.create({ data, include: { passenger: true, flight: true, train: true } });
  },

  update(id: string, data: Parameters<typeof prisma.booking.update>[0]['data']) {
    return prisma.booking.update({ where: { id }, data, include: { passenger: true, flight: true, train: true } });
  },
};

export const crewRepository = {
  async findMany(params: { role?: string; status?: string; search?: string; limit: number; offset: number }) {
    const where: Record<string, unknown> = {};
    const isSim = getIsSimulatedFilter();
    if (isSim !== undefined) where.isSimulated = isSim;
    if (params.role) where.role = params.role;
    if (params.status) where.status = params.status;
    if (params.search) {
      where.OR = [
        { name: { contains: params.search } },
        { employeeCode: { contains: params.search } },
        { baseLocation: { contains: params.search } },
      ];
    }
    const [items, total] = await Promise.all([
      prisma.crewMember.findMany({
        where,
        include: {
          assignedFlight: { select: { id: true, flightNumber: true, origin: true, destination: true } },
          assignedTrain: { select: { id: true, trainNumber: true, originStation: true, destStation: true } },
        },
        orderBy: { employeeCode: 'asc' },
        take: params.limit,
        skip: params.offset,
      }),
      prisma.crewMember.count({ where }),
    ]);
    return { items, total };
  },

  findById(id: string) {
    return prisma.crewMember.findUnique({
      where: { id },
      include: { assignedFlight: true, assignedTrain: true },
    });
  },

  create(data: Parameters<typeof prisma.crewMember.create>[0]['data']) {
    return prisma.crewMember.create({ data });
  },

  update(id: string, data: Parameters<typeof prisma.crewMember.update>[0]['data']) {
    return prisma.crewMember.update({ where: { id }, data });
  },
};
