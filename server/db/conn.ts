import { MongoClient, type Db } from "mongodb";

const uri = process.env.MONGO_CONN_STRING as string;
const client = new MongoClient(uri);

let _db: Db;

export default {
  connectToServer: function (callback: (err?: unknown) => void) {
    client.connect().then(
      (connectedClient) => {
        _db = connectedClient.db("UserData");
        console.log("Successfully connected to MongoDB.");
        return callback();
      },
      (err) => callback(err)
    );
  },

  getDb: function (): Db {
    return _db;
  },
};
