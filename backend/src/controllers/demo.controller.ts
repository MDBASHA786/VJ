import type { Request, Response } from 'express';
import { demoService, type DemoScenarioKey } from '../services/demo.service.js';

export const demoController = {
  async listScenarios(_req: Request, res: Response) {
    const scenarios = demoService.listScenarios();
    res.json({ data: scenarios, total: scenarios.length, isSimulated: true });
  },

  async prepareScenario(req: Request, res: Response) {
    const result = await demoService.prepareScenario(req.body.scenarioKey as DemoScenarioKey);
    res.json({ data: result, isSimulated: true });
  },

  async simulateDrift(req: Request, res: Response) {
    const result = await demoService.simulateOperationalDrift(String(req.params.id));
    res.json({ data: result, isSimulated: true });
  },

  async resetDemo(req: Request, res: Response) {
    const result = await demoService.resetDemoScenarios(req.body.confirm as string);
    res.json({ data: result, isSimulated: true });
  },
};
