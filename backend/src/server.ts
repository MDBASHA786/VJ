import { createApp } from './app.js';
import { env } from './config/env.js';
import { prisma } from './db/prisma.js';

// Validate required environment on startup
if (!env.databaseUrl) {
  console.error('[RESQ AI] FATAL: DATABASE_URL is not set. Set it in your .env file.');
  process.exit(1);
}

const app = createApp();

const server = app.listen(env.port, () => {
  console.log(`[RESQ AI Backend] listening on http://localhost:${env.port}`);
});

async function shutdown() {
  server.close(async () => {
    await prisma.$disconnect();
    process.exit(0);
  });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
