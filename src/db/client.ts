import { MongoClient, type Db } from 'mongodb';

export interface MongoEnvConfig {
  MONGODB_URI: string;
  MONGODB_DATABASE: string;
}

export interface MongoConnection {
  readonly client: MongoClient;
  readonly db: Db;
  connect: () => Promise<void>;
  close: () => Promise<void>;
  checkReadiness: () => Promise<boolean>;
}

export function createMongoConnection(env: MongoEnvConfig): MongoConnection {
  const client = new MongoClient(env.MONGODB_URI);
  const db = client.db(env.MONGODB_DATABASE);
  let connected = false;

  async function connect(): Promise<void> {
    if (!connected) {
      await client.connect();
      connected = true;
    }
  }

  async function close(): Promise<void> {
    if (connected) {
      await client.close();
      connected = false;
    }
  }

  async function checkReadiness(): Promise<boolean> {
    try {
      await connect();
      await db.command({ ping: 1 });
      return true;
    } catch {
      return false;
    }
  }

  return {
    client,
    db,
    connect,
    close,
    checkReadiness,
  };
}