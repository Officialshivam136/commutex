import { mkdirSync } from 'node:fs';
import path from 'node:path';
import mongoose from 'mongoose';
import type { Config } from '../config.js';
import { syncIndexes } from './models.js';

/**
 * Connects to MongoDB. With no MONGODB_URI in development, starts an embedded MongoDB that keeps its data in
 * server/.data/mongo, so `npm run dev` works without installing anything. (The first run downloads the MongoDB server
 * binary, about 100 MB, from mongodb.org.)
 */
export async function connectDatabase(config: Config): Promise<() => Promise<void>> {
  let uri = config.mongoUri;
  let stopEmbedded: (() => Promise<unknown>) | null = null;

  if (!uri) {
    if (config.env === 'production') throw new Error('MONGODB_URI is required in production.');
    const { MongoMemoryServer } = await import('mongodb-memory-server');
    const dbPath = path.resolve(process.cwd(), '.data', 'mongo');
    mkdirSync(dbPath, { recursive: true });
    const server = await MongoMemoryServer.create({
      instance: { dbPath, storageEngine: 'wiredTiger', port: 27027 },
      // Reuse the binary the tests already downloaded.
      binary: { downloadDir: path.resolve(process.cwd(), 'node_modules', '.cache', 'mongodb-memory-server') },
    });
    uri = server.getUri('commutex');
    stopEmbedded = () => server.stop({ doCleanup: false });
    console.log(`[db] embedded MongoDB for development, data in ${dbPath}`);
  }

  await mongoose.connect(uri, { serverSelectionTimeoutMS: 10_000 });
  await syncIndexes();
  return async () => {
    await mongoose.disconnect();
    if (stopEmbedded) await stopEmbedded();
  };
}
