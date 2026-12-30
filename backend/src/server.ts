import mongoose from 'mongoose';
import { createApp } from './app';
import { env } from './config/env';
import { logger } from './config/logger';

async function main() {
  try {
    await mongoose.connect(env.mongodbUri);
    logger.info('Connected to MongoDB');
  } catch (err) {
    logger.error({ err }, 'Failed to connect to MongoDB on startup');
    process.exit(1);
  }

  const app = createApp();
  const server = app.listen(env.port, () => {
    logger.info({ port: env.port }, 'MediRecall backend listening');
  });

  const shutdown = async (signal: string) => {
    logger.info({ signal }, 'Graceful shutdown initiated');
    server.close(async () => {
      await mongoose.connection.close();
      logger.info('HTTP server and MongoDB connection closed');
      process.exit(0);
    });
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

void main();
