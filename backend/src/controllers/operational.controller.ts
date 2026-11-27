import type { Request, Response } from 'express';
import { operationalService } from '../services/operational.service.js';
import { commandCenterService } from '../services/commandCenter.service.js';
import { PaginationQuerySchema } from '../schemas/index.js';

export const commandCenterController = {
  async getOverview(_req: Request, res: Response) {
    const data = await commandCenterService.getOverview();
    res.json({ data, isSimulated: true });
  },
};

export const flightController = {
  async list(req: Request, res: Response) {
    const q = PaginationQuerySchema.parse(req.query);
    const result = await operationalService.listFlights(q);
    res.json({ data: result.items, total: result.total, isSimulated: true });
  },
  async getById(req: Request, res: Response) {
    const item = await operationalService.getFlight(String(req.params.id));
    res.json({ data: item, isSimulated: true });
  },
  async create(req: Request, res: Response) {
    const item = await operationalService.createFlight(req.body);
    res.status(201).json({ data: item, isSimulated: true });
  },
  async update(req: Request, res: Response) {
    const item = await operationalService.updateFlight(String(req.params.id), req.body);
    res.json({ data: item, isSimulated: true });
  },
};

export const trainController = {
  async list(req: Request, res: Response) {
    const q = PaginationQuerySchema.parse(req.query);
    const result = await operationalService.listTrains(q);
    res.json({ data: result.items, total: result.total, isSimulated: true });
  },
  async getById(req: Request, res: Response) {
    const item = await operationalService.getTrain(String(req.params.id));
    res.json({ data: item, isSimulated: true });
  },
  async create(req: Request, res: Response) {
    const item = await operationalService.createTrain(req.body);
    res.status(201).json({ data: item, isSimulated: true });
  },
  async update(req: Request, res: Response) {
    const item = await operationalService.updateTrain(String(req.params.id), req.body);
    res.json({ data: item, isSimulated: true });
  },
};

export const passengerController = {
  async list(req: Request, res: Response) {
    const q = PaginationQuerySchema.parse(req.query);
    const result = await operationalService.listPassengers(q);
    res.json({ data: result.items, total: result.total, isSimulated: true });
  },
  async getById(req: Request, res: Response) {
    const item = await operationalService.getPassenger(String(req.params.id));
    res.json({ data: item, isSimulated: true });
  },
  async create(req: Request, res: Response) {
    const item = await operationalService.createPassenger(req.body);
    res.status(201).json({ data: item, isSimulated: true });
  },
  async update(req: Request, res: Response) {
    const item = await operationalService.updatePassenger(String(req.params.id), req.body);
    res.json({ data: item, isSimulated: true });
  },
};

export const bookingController = {
  async list(req: Request, res: Response) {
    const q = PaginationQuerySchema.parse(req.query);
    const result = await operationalService.listBookings(q);
    res.json({ data: result.items, total: result.total, isSimulated: true });
  },
  async getById(req: Request, res: Response) {
    const item = await operationalService.getBooking(String(req.params.id));
    res.json({ data: item, isSimulated: true });
  },
  async create(req: Request, res: Response) {
    const item = await operationalService.createBooking(req.body);
    res.status(201).json({ data: item, isSimulated: true });
  },
  async update(req: Request, res: Response) {
    const item = await operationalService.updateBooking(String(req.params.id), req.body);
    res.json({ data: item, isSimulated: true });
  },
};

export const crewController = {
  async list(req: Request, res: Response) {
    const q = PaginationQuerySchema.parse(req.query);
    const result = await operationalService.listCrew({ role: q.type, status: q.status, search: q.search, limit: q.limit, offset: q.offset });
    res.json({ data: result.items, total: result.total, isSimulated: true });
  },
  async getById(req: Request, res: Response) {
    const item = await operationalService.getCrewMember(String(req.params.id));
    res.json({ data: item, isSimulated: true });
  },
  async create(req: Request, res: Response) {
    const item = await operationalService.createCrewMember(req.body);
    res.status(201).json({ data: item, isSimulated: true });
  },
  async update(req: Request, res: Response) {
    const item = await operationalService.updateCrewMember(String(req.params.id), req.body);
    res.json({ data: item, isSimulated: true });
  },
};
