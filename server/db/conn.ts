import { MongoClient, type Db } from "mongodb";

const uri = process.env.MONGO_CONN_STRING as string;
const client = new MongoClient(uri);

let _db: Db;

export default {
  connectToServer: async function (): Promise<void> {
    const connectedClient = await client.connect();
    _db = connectedClient.db("UserData");
    console.log("Successfully connected to MongoDB.");
  },

  getDb: function (): Db {
    return _db;
  },
};
