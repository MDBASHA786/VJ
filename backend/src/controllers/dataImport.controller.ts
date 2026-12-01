import type { Request, Response } from 'express';
import { AppError } from '../middleware/errorHandler.js';
import { getRequestModeContext } from '../middleware/modeContext.js';
import { dataImportService, type ImportEntityType } from '../services/dataImport.service.js';

const VALID_ENTITIES = new Set<ImportEntityType>([
  'FLIGHTS',
  'AIRCRAFT',
  'PASSENGERS',
  'CREW',
  'AIRPORTS',
  'RAILWAY',
  'ASSETS',
  'DISRUPTIONS',
]);

export const dataImportController = {
  async getFormats(_req: Request, res: Response) {
    res.json({ data: dataImportService.getSupportedFormatsAndFields() });
  },

  async preview(req: Request, res: Response) {
    const file = (req as Request & { file?: Express.Multer.File }).file;
    if (!file) {
      throw new AppError(400, 'No CSV or XLSX file uploaded.', 'MISSING_FILE');
    }
    const entityType = String(req.body?.entityType ?? '').toUpperCase() as ImportEntityType;
    if (!VALID_ENTITIES.has(entityType)) {
      throw new AppError(400, `Invalid entityType: ${entityType}`, 'INVALID_ENTITY_TYPE');
    }
    let customMapping: Record<string, string> | undefined;
    if (typeof req.body?.columnMapping === 'string' && req.body.columnMapping.trim()) {
      try {
        customMapping = JSON.parse(req.body.columnMapping) as Record<string, string>;
      } catch {
        throw new AppError(400, 'Invalid columnMapping JSON.', 'INVALID_MAPPING');
      }
    }

    const data = await dataImportService.previewImport({
      buffer: file.buffer,
      fileName: file.originalname,
      entityType,
      customMapping,
    });
    res.json({ data });
  },

  async confirm(req: Request, res: Response) {
    const { workspaceId } = getRequestModeContext();
    const preview = req.body?.preview;
    if (!preview || !Array.isArray(preview.rows)) {
      throw new AppError(400, 'Valid preview payload is required to confirm import.', 'INVALID_PREVIEW');
    }
    const data = await dataImportService.confirmImport({ preview, workspaceId });
    res.status(201).json({ data });
  },

  async listHistory(_req: Request, res: Response) {
    const { workspaceId } = getRequestModeContext();
    const data = await dataImportService.listImportHistory(workspaceId);
    res.json({ data, total: data.length });
  },

  async getSummary(_req: Request, res: Response) {
    const data = await dataImportService.getNormalModeSummary();
    res.json({ data });
  },

  async clearNormalData(_req: Request, res: Response) {
    const data = await dataImportService.clearNormalModeData();
    res.json({ data });
  },

  async bulkImport(req: Request, res: Response) {
    const file = (req as Request & { file?: Express.Multer.File }).file;
    if (!file) throw new AppError(400, 'No XLSX file uploaded.', 'MISSING_FILE');
    if (!file.originalname.toLowerCase().endsWith('.xlsx') && !file.originalname.toLowerCase().endsWith('.xls')) {
      throw new AppError(400, 'Bulk import requires an Excel (.xlsx) file with one sheet per entity type.', 'INVALID_FORMAT');
    }
    const { workspaceId } = getRequestModeContext();
    const data = await dataImportService.bulkImportFromWorkbook({ buffer: file.buffer, workspaceId });
    res.status(201).json({ data });
  },
};
