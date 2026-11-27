import type { Request, Response } from 'express';
import { weatherService } from '../services/weather.service.js';

export const weatherController = {
  async getStatus(_req: Request, res: Response) {
    res.json({ data: weatherService.getStatus() });
  },

  async configure(req: Request, res: Response) {
    const status = weatherService.configure(req.body);
    res.json({ data: status });
  },

  async refresh(req: Request, res: Response) {
    const result = await weatherService.refreshWeather({
      force: Boolean(req.body?.force),
      locationCodes: Array.isArray(req.body?.locationCodes) ? req.body.locationCodes : undefined,
    });
    res.json({ data: result });
  },

  async listObservations(req: Request, res: Response) {
    const locationType = typeof req.query.locationType === 'string' ? req.query.locationType : undefined;
    const riskOnly = req.query.riskOnly === 'true';
    const result = await weatherService.getObservations({ locationType, riskOnly });
    res.json({ data: result });
  },

  async listAdvisories(req: Request, res: Response) {
    const status = typeof req.query.status === 'string' ? req.query.status : undefined;
    const riskLevel = typeof req.query.riskLevel === 'string' ? req.query.riskLevel : undefined;
    const advisories = await weatherService.listAdvisories({ status, riskLevel });
    res.json({ data: advisories, total: advisories.length });
  },

  async registerLocation(req: Request, res: Response) {
    const registered = weatherService.registerLocation(req.body);
    res.status(201).json({ data: registered });
  },

  async initiateAnalysis(req: Request, res: Response) {
    const result = await weatherService.initiateDisruptionAnalysis(String(req.params.id));
    res.json({ data: result });
  },
};
