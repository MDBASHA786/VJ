import type { Request, Response } from 'express';
import { intelligenceService } from '../services/intelligence.service.js';

export const intelligenceController = {
  async getRippleGraph(req: Request, res: Response) {
    const data = await intelligenceService.getRippleGraph(String(req.params.id));
    res.json({ data });
  },

  async simulateWhatIf(req: Request, res: Response) {
    const data = await intelligenceService.simulateWhatIf(String(req.params.id), {
      durationMin: Number(req.body.durationMin ?? 120),
      cancelFlightId: req.body.cancelFlightId ? String(req.body.cancelFlightId) : undefined,
    });
    res.json({ data });
  },

  async getPlanIntelligence(req: Request, res: Response) {
    const data = await intelligenceService.getPlanIntelligence(String(req.params.id));
    res.json({ data });
  },

  async getPredictiveRadar(_req: Request, res: Response) {
    const data = await intelligenceService.getPredictiveRadar();
    res.json({ data });
  },

  async assessCompensation(req: Request, res: Response) {
    const data = await intelligenceService.assessPassengerCompensation(String(req.params.id));
    res.json({ data });
  },

  async askPassengerAssistant(req: Request, res: Response) {
    const data = await intelligenceService.askPassengerAssistant(
      String(req.body.pnr),
      String(req.body.email),
      String(req.body.question)
    );
    res.json({ data });
  },

  async getOverridePatterns(_req: Request, res: Response) {
    const data = await intelligenceService.getOverridePatterns();
    res.json({ data });
  },

  async getMultimodalAlternatives(req: Request, res: Response) {
    const data = await intelligenceService.getMultimodalAlternatives(String(req.params.id));
    res.json({ data });
  },

  async getCrewReroster(req: Request, res: Response) {
    const data = await intelligenceService.getCrewRerosterRecommendations(String(req.params.id));
    res.json({ data });
  },

  async getCrowdDensity(_req: Request, res: Response) {
    const data = intelligenceService.getSimulatedCrowdDensity();
    res.json({ data });
  },
};
