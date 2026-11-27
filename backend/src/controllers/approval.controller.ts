import type { Request, Response } from 'express';
import { controllerApprovalService } from '../services/controllerApproval.service.js';
import { recoveryExecutionService } from '../services/recoveryExecution.service.js';

export const approvalController = {
  async listWorkspacePlans(req: Request, res: Response) {
    const status = typeof req.query.status === 'string' && req.query.status ? req.query.status : undefined;
    const severity = typeof req.query.severity === 'string' && req.query.severity ? req.query.severity : undefined;
    const priority = typeof req.query.priority === 'string' && req.query.priority ? Number(req.query.priority) : undefined;
    const plans = await controllerApprovalService.listWorkspacePlans({ status, severity, priority });
    res.json({ data: plans, total: plans.length, isSimulated: true });
  },

  async getApprovalDetails(req: Request, res: Response) {
    const details = await controllerApprovalService.getPlanApprovalDetails(String(req.params.id));
    res.json({ data: details, isSimulated: true });
  },

  async approvePlan(req: Request, res: Response) {
    const result = await controllerApprovalService.approveOption(String(req.params.id), req.body);
    res.json({ data: result, isSimulated: true });
  },

  async modifyOption(req: Request, res: Response) {
    const result = await controllerApprovalService.modifyOption(
      String(req.params.id),
      String(req.params.optionId),
      req.body
    );
    res.json({ data: result, isSimulated: true });
  },

  async rejectOption(req: Request, res: Response) {
    const result = await controllerApprovalService.rejectOption(
      String(req.params.id),
      String(req.params.optionId),
      req.body
    );
    res.json({ data: result, isSimulated: true });
  },

  async rejectPlan(req: Request, res: Response) {
    const result = await controllerApprovalService.rejectPlan(String(req.params.id), req.body);
    res.json({ data: result, isSimulated: true });
  },

  async executePlan(req: Request, res: Response) {
    const result = await recoveryExecutionService.executePlan(String(req.params.id), req.body);
    res.json({ data: result, isSimulated: true });
  },

  async getExecutionStatus(req: Request, res: Response) {
    const result = await recoveryExecutionService.getExecutionStatus(String(req.params.id));
    res.json({ data: result, isSimulated: true });
  },

  async getDecisions(req: Request, res: Response) {
    const decisions = await controllerApprovalService.getDecisions(String(req.params.id));
    res.json({ data: decisions, total: decisions.length, isSimulated: true });
  },
};
