import { flightRepository, trainRepository } from '../repositories/transport.repository.js';
import { passengerRepository, bookingRepository, crewRepository } from '../repositories/operations.repository.js';
import { auditService } from './audit.service.js';
import { AppError } from '../middleware/errorHandler.js';

export const operationalService = {
  // Flights
  listFlights: (params: { status?: string; search?: string; limit: number; offset: number }) =>
    flightRepository.findMany(params),

  async getFlight(id: string) {
    const flight = await flightRepository.findById(id);
    if (!flight) throw new AppError(404, 'FLIGHT_NOT_FOUND', `Flight ${id} not found`);
    return flight;
  },

  async createFlight(data: {
    flightNumber: string; airline: string; origin: string; destination: string;
    scheduledDep: Date; scheduledArr: Date; estimatedDep?: Date; estimatedArr?: Date;
    delayMinutes?: number; status?: string; aircraftAssetId?: string; gateAssetId?: string;
  }) {
    const created = await flightRepository.create({
      ...data,
      estimatedDep: data.estimatedDep ?? data.scheduledDep,
      estimatedArr: data.estimatedArr ?? data.scheduledArr,
      isSimulated: true,
    });
    await auditService.log({
      actorType: 'SYSTEM',
      actorId: 'api-operational',
      action: 'FLIGHT_CREATED',
      entityType: 'Flight',
      entityId: created.id,
      details: { flightNumber: created.flightNumber, origin: created.origin, destination: created.destination },
    });
    return created;
  },

  async updateFlight(id: string, data: Record<string, unknown>) {
    await this.getFlight(id);
    const updated = await flightRepository.update(id, data);
    await auditService.log({
      actorType: 'CONTROLLER',
      actorId: 'controller-1',
      action: 'FLIGHT_UPDATED',
      entityType: 'Flight',
      entityId: updated.id,
      details: data,
    });
    return updated;
  },

  // Trains
  listTrains: (params: { status?: string; search?: string; limit: number; offset: number }) =>
    trainRepository.findMany(params),

  async getTrain(id: string) {
    const train = await trainRepository.findById(id);
    if (!train) throw new AppError(404, 'TRAIN_NOT_FOUND', `Train ${id} not found`);
    return train;
  },

  async createTrain(data: {
    trainNumber: string; operator: string; line: string; originStation: string; destStation: string;
    scheduledDep: Date; scheduledArr: Date; estimatedDep?: Date; estimatedArr?: Date;
    delayMinutes?: number; status?: string; trainsetAssetId?: string; trackAssetId?: string;
  }) {
    const created = await trainRepository.create({
      ...data,
      estimatedDep: data.estimatedDep ?? data.scheduledDep,
      estimatedArr: data.estimatedArr ?? data.scheduledArr,
      isSimulated: true,
    });
    await auditService.log({
      actorType: 'SYSTEM',
      actorId: 'api-operational',
      action: 'TRAIN_CREATED',
      entityType: 'Train',
      entityId: created.id,
      details: { trainNumber: created.trainNumber, line: created.line },
    });
    return created;
  },

  async updateTrain(id: string, data: Record<string, unknown>) {
    await this.getTrain(id);
    const updated = await trainRepository.update(id, data);
    await auditService.log({
      actorType: 'CONTROLLER',
      actorId: 'controller-1',
      action: 'TRAIN_UPDATED',
      entityType: 'Train',
      entityId: updated.id,
      details: data,
    });
    return updated;
  },

  // Passengers
  listPassengers: (params: { tier?: string; status?: string; search?: string; limit: number; offset: number }) =>
    passengerRepository.findMany(params),

  async getPassenger(id: string) {
    const pax = await passengerRepository.findById(id);
    if (!pax) throw new AppError(404, 'PASSENGER_NOT_FOUND', `Passenger ${id} not found`);
    return pax;
  },

  async createPassenger(data: Parameters<typeof passengerRepository.create>[0]) {
    const created = await passengerRepository.create({ ...data, isSimulated: true });
    await auditService.log({
      actorType: 'SYSTEM',
      actorId: 'api-operational',
      action: 'PASSENGER_CREATED',
      entityType: 'Passenger',
      entityId: created.id,
      details: { fullName: created.fullName, tier: created.tier },
    });
    return created;
  },

  async updatePassenger(id: string, data: Parameters<typeof passengerRepository.update>[1]) {
    await this.getPassenger(id);
    const updated = await passengerRepository.update(id, data);
    await auditService.log({
      actorType: 'CONTROLLER',
      actorId: 'controller-1',
      action: 'PASSENGER_UPDATED',
      entityType: 'Passenger',
      entityId: updated.id,
      details: data as Record<string, unknown>,
    });
    return updated;
  },

  // Bookings
  listBookings: (params: { status?: string; search?: string; limit: number; offset: number }) =>
    bookingRepository.findMany(params),

  async getBooking(id: string) {
    const booking = await bookingRepository.findById(id);
    if (!booking) throw new AppError(404, 'BOOKING_NOT_FOUND', `Booking ${id} not found`);
    return booking;
  },

  async createBooking(data: Parameters<typeof bookingRepository.create>[0]) {
    const created = await bookingRepository.create({ ...data, isSimulated: true });
    await auditService.log({
      actorType: 'SYSTEM',
      actorId: 'api-operational',
      action: 'BOOKING_CREATED',
      entityType: 'Booking',
      entityId: created.id,
      details: { pnr: created.pnr, passengerId: created.passengerId },
    });
    return created;
  },

  async updateBooking(id: string, data: Parameters<typeof bookingRepository.update>[1]) {
    await this.getBooking(id);
    const updated = await bookingRepository.update(id, data);
    await auditService.log({
      actorType: 'CONTROLLER',
      actorId: 'controller-1',
      action: 'BOOKING_UPDATED',
      entityType: 'Booking',
      entityId: updated.id,
      details: data as Record<string, unknown>,
    });
    return updated;
  },

  // Crew
  listCrew: (params: { role?: string; status?: string; search?: string; limit: number; offset: number }) =>
    crewRepository.findMany(params),

  async getCrewMember(id: string) {
    const crew = await crewRepository.findById(id);
    if (!crew) throw new AppError(404, 'CREW_NOT_FOUND', `Crew member ${id} not found`);
    return crew;
  },

  async createCrewMember(data: Parameters<typeof crewRepository.create>[0]) {
    const created = await crewRepository.create({ ...data, isSimulated: true });
    await auditService.log({
      actorType: 'SYSTEM',
      actorId: 'api-operational',
      action: 'CREW_CREATED',
      entityType: 'CrewMember',
      entityId: created.id,
      details: { employeeCode: created.employeeCode, role: created.role },
    });
    return created;
  },

  async updateCrewMember(id: string, data: Parameters<typeof crewRepository.update>[1]) {
    await this.getCrewMember(id);
    const updated = await crewRepository.update(id, data);
    await auditService.log({
      actorType: 'CONTROLLER',
      actorId: 'controller-1',
      action: 'CREW_UPDATED',
      entityType: 'CrewMember',
      entityId: updated.id,
      details: data as Record<string, unknown>,
    });
    return updated;
  },
};
