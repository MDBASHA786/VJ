import { prisma } from '../db/prisma.js';

export interface AuditEntryInput {
  disruptionId?: string | null;
  actorType: 'SYSTEM' | 'AI_AGENT' | 'CONTROLLER';
  actorId: string;
  action: string;
  entityType: string;
  entityId: string;
  details?: Record<string, unknown>;
}

export const auditService = {
  async log(entry: AuditEntryInput) {
    return prisma.auditLog.create({
      data: {
        disruptionId: entry.disruptionId ?? null,
        actorType: entry.actorType,
        actorId: entry.actorId,
        action: entry.action,
        entityType: entry.entityType,
        entityId: entry.entityId,
        detailsJson: JSON.stringify(entry.details ?? {}),
        isSimulated: true,
      },
    });
  },

  async list(params: { entityType?: string; disruptionId?: string; limit: number; offset: number }) {
    const where: Record<string, unknown> = {};
    if (params.entityType) where.entityType = params.entityType;
    if (params.disruptionId) where.disruptionId = params.disruptionId;

    const [items, total] = await Promise.all([
      prisma.auditLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take: params.limit,
        skip: params.offset,
      }),
      prisma.auditLog.count({ where }),
    ]);

    return { items, total };
  },

  async findById(id: string) {
    return prisma.auditLog.findUnique({ where: { id } });
  },
};
