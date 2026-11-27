import type { Request, Response } from 'express';
import { liveIntelligenceService } from '../services/liveIntelligence.service.js';

export const liveIntelligenceController = {
  async searchLocations(req: Request, res: Response) {
    const q = typeof req.query.q === 'string' ? req.query.q : '';
    const type = req.query.type === 'AIRPORT' || req.query.type === 'RAILWAY' ? req.query.type : undefined;
    const data = liveIntelligenceService.searchLocations(q, type);
    res.json({ data, total: data.length });
  },

  async findNearestLocation(req: Request, res: Response) {
    const lat = Number(req.query.lat);
    const lon = Number(req.query.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
      res.status(400).json({ error: { message: 'Valid lat and lon query parameters are required.' } });
      return;
    }
    const type = req.query.type === 'AIRPORT' || req.query.type === 'RAILWAY' ? req.query.type : undefined;
    const data = liveIntelligenceService.findNearestLocation(lat, lon, type);
    res.json({ data });
  },

  async analyzeLocation(req: Request, res: Response) {
    const code = String(req.params.code);
    const refresh = req.query.refresh !== 'false';
    const data = await liveIntelligenceService.analyzeLocation(code, refresh);
    res.json({ data });
  },

  async extractProblem(req: Request, res: Response) {
    const data = await liveIntelligenceService.extractProblemFromText(req.body);
    res.json({ data });
  },

  async simulateUserProblem(req: Request, res: Response) {
    const data = await liveIntelligenceService.simulateUserProblem(req.body);
    res.json({ data });
  },

  async createAndAnalyzeUserDisruption(req: Request, res: Response) {
    const data = await liveIntelligenceService.createAndAnalyzeUserDisruption(req.body);
    res.status(201).json({ data });
  },

  async getProvidersHealth(_req: Request, res: Response) {
    const data = liveIntelligenceService.getProvidersHealth();
    res.json({ data });
  },
};
