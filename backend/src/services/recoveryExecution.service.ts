import { prisma } from '../db/prisma.js';
import { AppError } from '../middleware/errorHandler.js';
import { getRelatedLocations } from '../rules/disruptionRules.js';
import { validateRecoveryOption, type StrategyType } from './recoveryValidation.service.js';
import { auditService } from './audit.service.js';
import { agentOrchestrator } from '../agents/agentOrchestrator.js';
import { notificationService } from './notification.service.js';

export const recoveryExecutionService = {
  /**
   * Executes an APPROVED recovery plan atomically inside a database transaction.
   * Enforces approval gate, prevents duplicate execution, checks for outdated plans,
   * revalidates constraints, and rolls back all changes on failure.
   */
  async executePlan(
    planId: string,
    payload: {
      controllerId: string;
      controllerName: string;
      simulateFailure?: boolean;
    }
  ) {
    const plan = await prisma.recoveryPlan.findUnique({
      where: { id: planId },
      include: {
        disruption: {
          include: {
            impacts: {
              include: {
                flight: { include: { bookings: true } },
                train: { include: { bookings: true } },
              },
            },
            workOrders: true,
          },
        },
        options: true,
      },
    });

    if (!plan) {
      throw new AppError(404, 'RECOVERY_PLAN_NOT_FOUND', `RecoveryPlan ${planId} not found`);
    }

    // 1. Prevent duplicate execution
    if (plan.status === 'EXECUTED' || plan.status === 'EXECUTING') {
      throw new AppError(409, 'ALREADY_EXECUTED', `RecoveryPlan ${plan.code} is already ${plan.status}.`);
    }

    // 2. Enforce explicit controller approval
    if (plan.status !== 'APPROVED' || !plan.selectedOptionId) {
      throw new AppError(
        400,
        'APPROVAL_REQUIRED',
        `RecoveryPlan ${plan.code} cannot be executed without explicit controller approval (current status: ${plan.status}).`
      );
    }

    const selectedOption = plan.options.find((o) => o.id === plan.selectedOptionId);
    if (!selectedOption || selectedOption.isRejected) {
      throw new AppError(400, 'INVALID_SELECTED_OPTION', 'Selected recovery option is missing or rejected.');
    }

    // 3. Verify plan is not outdated
    const replanCheck = await agentOrchestrator.checkDynamicReplan(plan.disruptionId);
    if (replanCheck.replanNeeded) {
      await prisma.recoveryPlan.update({
        where: { id: plan.id },
        data: { status: 'EXPIRED', replanNeeded: true, replanReason: replanCheck.replanReason },
      });
      await auditService.log({
        disruptionId: plan.disruptionId,
        actorType: 'SYSTEM',
        actorId: 'execution-engine',
        action: 'REVALIDATION_FAILED',
        entityType: 'RecoveryPlan',
        entityId: plan.id,
        details: { reason: 'PLAN_EXPIRED_BEFORE_EXECUTION', replanReason: replanCheck.replanReason },
      });
      throw new AppError(409, 'PLAN_EXPIRED', `RecoveryPlan ${plan.code} is outdated and marked EXPIRED: ${replanCheck.replanReason}`);
    }

    // 4. Revalidate operational constraints against live DB
    const relatedLocations = getRelatedLocations(plan.disruption.location);
    const [assets, standbyCrew, altFlights, altTrains] = await Promise.all([
      prisma.asset.findMany({ where: { isSimulated: plan.disruption.isSimulated, location: { in: relatedLocations } } }),
      prisma.crewMember.findMany({ where: { isSimulated: plan.disruption.isSimulated, baseLocation: { in: relatedLocations }, status: 'STANDBY' } }),
      prisma.flight.findMany({
        where: {
          isSimulated: plan.disruption.isSimulated,
          status: { in: ['SCHEDULED', 'BOARDING'] },
          OR: [{ origin: { in: relatedLocations } }, { destination: { in: relatedLocations } }],
        },
      }),
      prisma.train.findMany({
        where: {
          isSimulated: plan.disruption.isSimulated,
          status: { in: ['SCHEDULED', 'RUNNING'] },
          OR: [{ originStation: { in: relatedLocations } }, { destStation: { in: relatedLocations } }],
        },
      }),
    ]);

    const affectedFlightsCount = plan.disruption.impacts.filter((i) => Boolean(i.flightId)).length;
    const affectedTrainsCount = plan.disruption.impacts.filter((i) => Boolean(i.trainId)).length;
    const passengerIds = new Set<string>();
    let connectingCount = 0;
    let crewAtRiskCount = 0;
    for (const imp of plan.disruption.impacts) {
      for (const b of imp.flight?.bookings ?? []) {
        passengerIds.add(b.passengerId);
        if (b.connectionBookingId) connectingCount++;
      }
      for (const b of imp.train?.bookings ?? []) {
        passengerIds.add(b.passengerId);
        if (b.connectionBookingId) connectingCount++;
      }
      crewAtRiskCount += imp.crewAtRisk;
    }

    const reval = validateRecoveryOption({
      strategyType: selectedOption.strategyType as StrategyType,
      disruptionCategory: plan.disruption.category,
      scenarioType: plan.disruption.scenarioType,
      expectedDurationMin: plan.disruption.expectedDurationMin,
      affectedFlightsCount,
      affectedTrainsCount,
      affectedPassengersCount: passengerIds.size,
      connectingJourneysCount: connectingCount,
      specialNeedsPassengersCount: 0,
      crewAtRiskCount,
      standbyCrewAvailableCount: standbyCrew.length,
      operationalSpareAircraftCount: assets.filter((a) => a.type === 'AIRCRAFT' && a.status === 'OPERATIONAL').length,
      operationalSpareTrainsetCount: assets.filter((a) => a.type === 'TRAINSET' && a.status === 'OPERATIONAL').length,
      faultedRunwayOrTrackCount: assets.filter(
        (a) => (a.type === 'RUNWAY' || a.type === 'TRACK' || a.type === 'SIGNAL' || a.type === 'POWER') && a.status === 'FAULTED'
      ).length,
      alternativeScheduledServicesCount: altFlights.length + altTrains.length,
      estimatedAlternativeSeatCapacity: altFlights.length * 45 + altTrains.length * 90,
    });

    if (reval.validationStatus === 'BLOCKED') {
      await auditService.log({
        disruptionId: plan.disruptionId,
        actorType: 'SYSTEM',
        actorId: 'execution-engine',
        action: 'REVALIDATION_FAILED',
        entityType: 'RecoveryPlan',
        entityId: plan.id,
        details: { optionCode: selectedOption.code, constraints: reval.constraints },
      });
      throw new AppError(400, 'VALIDATION_FAILED', `Execution blocked by live rules: ${reval.constraints.join(' ')}`);
    }

    const startedAt = new Date();
    // Atomic concurrency lock: only ONE caller can transition APPROVED -> EXECUTING
    const lock = await prisma.recoveryPlan.updateMany({
      where: { id: plan.id, status: 'APPROVED' },
      data: { status: 'EXECUTING', executionStartedAt: startedAt, executionError: null },
    });
    if (lock.count === 0) {
      throw new AppError(409, 'ALREADY_EXECUTED', `RecoveryPlan ${plan.code} is already executing or executed.`);
    }

    await auditService.log({
      disruptionId: plan.disruptionId,
      actorType: 'CONTROLLER',
      actorId: payload.controllerId,
      action: 'EXECUTION_STARTED',
      entityType: 'RecoveryPlan',
      entityId: plan.id,
      details: { planCode: plan.code, optionCode: selectedOption.code, controllerName: payload.controllerName },
    });

    // 5. Atomic execution inside Prisma transaction
    try {
      const executionSummary = await prisma.$transaction(async (tx) => {

        let flightsUpdated = 0;
        let trainsUpdated = 0;
        let bookingsRebooked = 0;
        let workOrdersApproved = 0;
        const rebookedBookingIds: string[] = [];
        const seenPassengerIds = new Set<string>();

        // Update affected service schedules deterministically
        for (const imp of plan.disruption.impacts) {
          if (imp.flight) {
            const newDelay = selectedOption.expectedDelayMinutes;
            const newEstDep = new Date(imp.flight.scheduledDep.getTime() + newDelay * 60000);
            const newEstArr = new Date(imp.flight.scheduledArr.getTime() + newDelay * 60000);
            await tx.flight.update({
              where: { id: imp.flight.id },
              data: {
                delayMinutes: newDelay,
                estimatedDep: newEstDep,
                estimatedArr: newEstArr,
                status: 'DELAYED',
              },
            });
            flightsUpdated++;
          }
          if (imp.train) {
            const newDelay = selectedOption.expectedDelayMinutes;
            const newEstDep = new Date(imp.train.scheduledDep.getTime() + newDelay * 60000);
            const newEstArr = new Date(imp.train.scheduledArr.getTime() + newDelay * 60000);
            await tx.train.update({
              where: { id: imp.train.id },
              data: {
                delayMinutes: newDelay,
                estimatedDep: newEstDep,
                estimatedArr: newEstArr,
                status: 'DELAYED',
              },
            });
            trainsUpdated++;
          }
        }

        // Update passenger booking allocations (prevent duplicates & respect recovered count cap)
        const maxToRebook = selectedOption.passengersRecoveredCount;
        for (const imp of plan.disruption.impacts) {
          const bookings = [...(imp.flight?.bookings ?? []), ...(imp.train?.bookings ?? [])];
          for (const b of bookings) {
            if (bookingsRebooked >= maxToRebook) break;
            if (b.status === 'CANCELLED' || b.status === 'REBOOKED') continue;
            if (seenPassengerIds.has(b.passengerId)) continue;

            const originalJourney = b.originalJourneyJson
              ? b.originalJourneyJson
              : JSON.stringify(
                  imp.flight
                    ? {
                        type: 'FLIGHT',
                        serviceNumber: imp.flight.flightNumber,
                        origin: imp.flight.origin,
                        destination: imp.flight.destination,
                        scheduledDep: imp.flight.scheduledDep,
                        previousStatus: b.status,
                      }
                    : imp.train
                    ? {
                        type: 'TRAIN',
                        serviceNumber: imp.train.trainNumber,
                        origin: imp.train.originStation,
                        destination: imp.train.destStation,
                        scheduledDep: imp.train.scheduledDep,
                        previousStatus: b.status,
                      }
                    : null
                );

            await tx.booking.update({
              where: { id: b.id },
              data: {
                status: 'REBOOKED',
                originalJourneyJson: originalJourney,
                rebookedAt: new Date(),
              },
            });
            seenPassengerIds.add(b.passengerId);
            rebookedBookingIds.push(b.id);
            bookingsRebooked++;
          }
        }

        // Approve any DRAFT work orders tied to this disruption
        for (const wo of plan.disruption.workOrders) {
          if (wo.status === 'DRAFT') {
            await tx.workOrder.update({
              where: { id: wo.id },
              data: { status: 'OPEN', approvedByController: true },
            });
            workOrdersApproved++;
          }
        }

        // Simulate failure after mutations to verify full DB rollback
        if (payload.simulateFailure) {
          throw new Error('Simulated execution failure for transaction rollback verification');
        }

        const completedAt = new Date();
        const resultPayload = {
          planCode: plan.code,
          optionCode: selectedOption.code,
          strategyType: selectedOption.strategyType,
          executedBy: payload.controllerName,
          flightsUpdated,
          trainsUpdated,
          bookingsRebooked,
          workOrdersApproved,
          notificationsSent: 0, // Notifications are NOT dispatched in Step 6
          completedAt: completedAt.toISOString(),
        };

        await tx.recoveryPlan.update({
          where: { id: plan.id },
          data: {
            status: 'EXECUTED',
            executedAt: completedAt,
            executionResultJson: JSON.stringify(resultPayload),
          },
        });

        await tx.disruption.update({
          where: { id: plan.disruptionId },
          data: { status: 'EXECUTING' },
        });

        return resultPayload;
      });

      await auditService.log({
        disruptionId: plan.disruptionId,
        actorType: 'CONTROLLER',
        actorId: payload.controllerId,
        action: 'EXECUTION_SUCCEEDED',
        entityType: 'RecoveryPlan',
        entityId: plan.id,
        details: executionSummary,
      });

      // Step 7: Automated post-execution notification workflow (runs strictly AFTER execution commits)
      const generated = await notificationService.generateForExecutedPlan(plan.id);
      const dispatched = await notificationService.dispatchPending({ recoveryPlanId: plan.id });

      return {
        status: 'EXECUTED',
        result: {
          ...executionSummary,
          notificationsGenerated: generated.createdCount,
          notificationsDispatched: dispatched.deliveredCount,
          notificationsFailed: dispatched.failedCount,
        },
        isSimulated: true,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Execution transaction failed';
      await prisma.recoveryPlan.update({
        where: { id: plan.id },
        data: { status: 'FAILED', executionError: msg },
      });

      await auditService.log({
        disruptionId: plan.disruptionId,
        actorType: 'SYSTEM',
        actorId: 'execution-engine',
        action: 'EXECUTION_FAILED',
        entityType: 'RecoveryPlan',
        entityId: plan.id,
        details: { error: msg, rolledBack: true },
      });

      throw new AppError(500, 'EXECUTION_FAILED', `Execution rolled back: ${msg}`);
    }
  },

  async getExecutionStatus(planId: string) {
    const plan = await prisma.recoveryPlan.findUnique({
      where: { id: planId },
      select: {
        id: true,
        code: true,
        status: true,
        approvedAt: true,
        approvedBy: true,
        executionStartedAt: true,
        executedAt: true,
        executionResultJson: true,
        executionError: true,
        selectedOptionId: true,
      },
    });
    if (!plan) {
      throw new AppError(404, 'RECOVERY_PLAN_NOT_FOUND', `RecoveryPlan ${planId} not found`);
    }
    return {
      ...plan,
      executionResult: plan.executionResultJson ? JSON.parse(plan.executionResultJson) : null,
      isSimulated: true,
    };
  },
};
