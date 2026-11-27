import type { Request, Response } from 'express';
import { assetService } from '../services/asset.service.js';
import { PaginationQuerySchema } from '../schemas/index.js';

export const assetController = {
  async list(req: Request, res: Response) {
    const q = PaginationQuerySchema.parse(req.query);
    const result = await assetService.listAssets(q);
    res.json({ data: result.items, total: result.total, isSimulated: true });
  },
  async getById(req: Request, res: Response) {
    const item = await assetService.getAsset(String(req.params.id));
    res.json({ data: item, isSimulated: true });
  },
  async create(req: Request, res: Response) {
    const item = await assetService.createAsset(req.body);
    res.status(201).json({ data: item, isSimulated: true });
  },
  async update(req: Request, res: Response) {
    const item = await assetService.updateAsset(String(req.params.id), req.body);
    res.json({ data: item, isSimulated: true });
  },
};

export const workOrderController = {
  async list(req: Request, res: Response) {
    const q = PaginationQuerySchema.parse(req.query);
    const result = await assetService.listWorkOrders({ status: q.status, limit: q.limit, offset: q.offset });
    res.json({ data: result.items, total: result.total, isSimulated: true });
  },
  async getById(req: Request, res: Response) {
    const item = await assetService.getWorkOrder(String(req.params.id));
    res.json({ data: item, isSimulated: true });
  },
  async create(req: Request, res: Response) {
    const item = await assetService.createWorkOrder(req.body);
    res.status(201).json({ data: item, isSimulated: true });
  },
  async update(req: Request, res: Response) {
    const item = await assetService.updateWorkOrder(String(req.params.id), req.body);
    res.json({ data: item, isSimulated: true });
  },
};
