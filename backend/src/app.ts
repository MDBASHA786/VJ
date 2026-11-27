import express from 'express';
import cors from 'cors';
import { env } from './config/env.js';
import { apiRouter } from './routes/index.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { modeContextMiddleware } from './middleware/modeContext.js';

export function createApp() {
  const app = express();

  app.use(
    cors({
      origin: env.corsOrigin,
      allowedHeaders: ['Content-Type', 'Authorization', 'X-Resq-Mode', 'X-Resq-Workspace'],
    })
  );
  app.use(express.json({ limit: '2mb' }));
  app.use(modeContextMiddleware);

  app.use('/api/v1', apiRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
