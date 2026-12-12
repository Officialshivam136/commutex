import { MongoMemoryServer } from 'mongodb-memory-server';

let server: MongoMemoryServer | undefined;

/** One throwaway MongoDB for the whole test run (downloaded once, then cached). */
export async function setup() {
  server = await MongoMemoryServer.create();
  process.env.TEST_MONGODB_URI = server.getUri();
}

export async function teardown() {
  await server?.stop();
}
