import { MongoClient, MongoServerError, type Db } from "mongodb";

let db: Db | null = null;

/** Whether an insert or update broke a unique index (MongoDB error 11000, "duplicate key"). */
export function isDuplicateKeyError(err: unknown): boolean {
  return err instanceof MongoServerError && err.code === 11000;
}

export default {
  /** Connects using MONGO_CONN_STRING. Run once at startup (server.ts), before handling requests. */
  connectToServer: async function (): Promise<void> {
    const uri = process.env.MONGO_CONN_STRING;
    if (!uri) throw new Error("MONGO_CONN_STRING isn't set. Add it to server/config.env.");
    const client = await new MongoClient(uri).connect();
    db = client.db("UserData");
    console.log("Successfully connected to MongoDB.");
  },

  getDb: function (): Db {
    if (!db) throw new Error("Not connected to MongoDB yet.");
    return db;
  },
};
