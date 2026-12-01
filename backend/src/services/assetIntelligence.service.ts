import { prisma } from '../db/prisma.js';
import { auditService } from './audit.service.js';
import { evaluateAssetConditionRule, type ScenarioType } from '../rules/disruptionRules.js';

export const assetIntelligenceService = {
  /**
   * Evaluates assets impacted by a disruption, updates operational condition only
   * when justified by deterministic rules, and creates a suggested (DRAFT) WorkOrder
   * when maintenance is required. Never auto-closes work orders.
   */
  async evaluateImpactedAssets(params: {
    disruptionId: string;
    scenarioType: ScenarioType;
    location: string;
    assetLocations?: string[];
    rootAssetId: string | null;
    expectedDurationMin: number;
    relatedServiceCount: number;
    isSimulated?: boolean;
  }) {
    const { disruptionId, scenarioType, location, assetLocations, rootAssetId, expectedDurationMin, relatedServiceCount, isSimulated } = params;

    const candidateAssets = await prisma.asset.findMany({
      where: {
        ...(isSimulated !== undefined ? { isSimulated } : {}),
        OR: [
          ...(rootAssetId ? [{ id: rootAssetId }] : []),
          ...(assetLocations && assetLocations.length > 0
            ? [{ location: { in: assetLocations } }]
            : [{ location: { contains: location } }]),
        ],
      },
      orderBy: { code: 'asc' },
    });

    const evaluatedAssets = [];
    const suggestedWorkOrders = [];

    for (const asset of candidateAssets) {
      const isRootAsset = asset.id === rootAssetId;
      const ruleResult = evaluateAssetConditionRule({
        scenarioType,
        currentStatus: asset.status,
        currentHealth: asset.healthScore,
        isRootAsset,
      });

      let currentAsset = asset;
      if (ruleResult.shouldUpdateStatus && (asset.status !== ruleResult.nextStatus || asset.healthScore !== ruleResult.nextHealth)) {
        currentAsset = await prisma.asset.update({
          where: { id: asset.id },
          data: {
            status: ruleResult.nextStatus,
            healthScore: ruleResult.nextHealth,
            lastTelemetryAt: new Date(),
          },
        });

        await auditService.log({
          disruptionId,
          actorType: 'SYSTEM',
          actorId: 'asset-intelligence',
          action: 'ASSET_STATUS_CHANGED',
          entityType: 'Asset',
          entityId: asset.id,
          details: {
            assetCode: asset.code,
            previousStatus: asset.status,
            newStatus: ruleResult.nextStatus,
            previousHealth: asset.healthScore,
            newHealth: ruleResult.nextHealth,
            reason: ruleResult.reason,
          },
        });
      }

      if (ruleResult.requiresMaintenance && isRootAsset) {
        // Prevent duplicate suggested work orders for the same disruption + asset
        const existingWo = await prisma.workOrder.findFirst({
          where: {
            disruptionId,
            assetId: asset.id,
            status: { in: ['DRAFT', 'OPEN', 'IN_PROGRESS'] },
          },
        });

        if (!existingWo) {
          const woCode = `WO-${Math.floor(2000 + Math.random() * 7999)}`;
          const wo = await prisma.workOrder.create({
            data: {
              code: woCode,
              disruptionId,
              assetId: asset.id,
              title: `[SUGGESTED] Inspect & Remediate ${asset.code} (${scenarioType.replace(/_/g, ' ')})`,
              description: `${ruleResult.reason}. Impacts ${relatedServiceCount} service(s). Requires controller/engineering approval before dispatch.`,
              priority: ruleResult.workOrderPriority,
              status: 'DRAFT',
              assignedTeam: asset.type === 'TRAINSET' || asset.type === 'SIGNAL' || asset.type === 'TRACK' || asset.type === 'POWER'
                ? 'Rail Infrastructure Maintenance'
                : 'Airport & Fleet Engineering',
              estimatedResolutionAt: new Date(Date.now() + expectedDurationMin * 60_000),
              approvedByController: false,
              isSimulated: isSimulated ?? true,
            },
            include: { asset: true },
          });

          suggestedWorkOrders.push(wo);

          await auditService.log({
            disruptionId,
            actorType: 'SYSTEM',
            actorId: 'asset-intelligence',
            action: 'SUGGESTED_WORK_ORDER_CREATED',
            entityType: 'WorkOrder',
            entityId: wo.id,
            details: {
              code: wo.code,
              assetCode: asset.code,
              priority: wo.priority,
              status: 'DRAFT',
            },
          });
        } else {
          suggestedWorkOrders.push(existingWo);
        }
      }

      evaluatedAssets.push({
        ...currentAsset,
        isRootAsset,
        impactReason: ruleResult.reason,
        requiresMaintenance: ruleResult.requiresMaintenance,
        relatedServiceCount,
      });
    }

    return {
      evaluatedAssets,
      suggestedWorkOrders,
    };
  },
};
