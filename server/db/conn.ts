import { MongoClient, MongoServerError, type Db } from "mongodb";

let client: MongoClient | null = null;
let db: Db | null = null;

/** Whether an insert or update broke a unique index (MongoDB error 11000, "duplicate key"). */
export function isDuplicateKeyError(err: unknown): boolean {
  return err instanceof MongoServerError && err.code === 11000;
}

export default {
  /**
   * Connects to `uri`, by default MONGO_CONN_STRING. Run once at startup (server.ts), before handling requests.
   * Tests pass the address of their own in-memory database.
   */
  connectToServer: async function (uri = process.env.MONGO_CONN_STRING): Promise<void> {
    if (!uri) throw new Error("MONGO_CONN_STRING isn't set. Add it to server/config.env.");
    client = await new MongoClient(uri).connect();
    db = client.db("UserData");
  },

  getDb: function (): Db {
    if (!db) throw new Error("Not connected to MongoDB yet.");
    return db;
  },

  /** Closes the connection (used by tests when they finish). */
  disconnect: async function (): Promise<void> {
    await client?.close();
    client = null;
    db = null;
  },
};
