import { AsyncLocalStorage } from 'node:async_hooks';
import type { NextFunction, Request, Response } from 'express';

export type ResqAppMode = 'normal' | 'demo' | 'all';

export interface RequestModeContext {
  mode: ResqAppMode;
  workspaceId: string;
}

const storage = new AsyncLocalStorage<RequestModeContext>();

export function modeContextMiddleware(req: Request, _res: Response, next: NextFunction) {
  const rawMode = String(req.header('x-resq-mode') ?? '').toLowerCase().trim();
  const mode: ResqAppMode = rawMode === 'normal' ? 'normal' : rawMode === 'demo' ? 'demo' : 'all';
  const rawWs = String(req.header('x-resq-workspace') ?? 'default').trim();
  const workspaceId = rawWs.slice(0, 64) || 'default';

  storage.run({ mode, workspaceId }, () => next());
}

export function getRequestModeContext(): RequestModeContext {
  return storage.getStore() ?? { mode: 'all', workspaceId: 'default' };
}

/**
 * Returns `false` in Normal Mode (user-uploaded/entered records only),
 * `true` in Demo Mode (seeded/simulated records only),
 * or `undefined` when no X-Resq-Mode header was sent (legacy test compatibility).
 */
export function getIsSimulatedFilter(): boolean | undefined {
  const { mode } = getRequestModeContext();
  if (mode === 'normal') return false;
  if (mode === 'demo') return true;
  return undefined;
}
