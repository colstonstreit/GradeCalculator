import { MongoMemoryServer } from "mongodb-memory-server";
import request from "supertest";
import { afterAll, beforeAll, beforeEach } from "vitest";
import { createApp } from "../app";
import { connectToServer, disconnect, getDb } from "../db/conn";
import { setUpCollections } from "../db/setup";

/**
 * For route tests: runs a throwaway MongoDB for the test file (the version is pinned in package.json),
 * with the app's indexes, and empties it before each test. Each call to `newClient` makes a fresh app
 * (so login limits start over) and a client that keeps cookies, like a browser.
 */
export function useTestApp() {
  let mongo: MongoMemoryServer | undefined;

  beforeAll(async () => {
    mongo = await MongoMemoryServer.create();
    await connectToServer(mongo.getUri());
    await setUpCollections();
  }, 120_000); // the first run may download MongoDB

  beforeEach(async () => {
    const db = getDb();
    for (const name of ["Users", "Courses", "Sessions"]) await db.collection(name).deleteMany({});
  });

  afterAll(async () => {
    await disconnect();
    await mongo?.stop();
  });

  return {
    newClient: (app = createApp({ logRequests: false })) => ({ app, agent: request.agent(app) }),
    db: () => getDb(),
  };
}

/** Registers `username` through the API, leaving `agent` logged in. */
export async function registered(agent: ReturnType<typeof request.agent>, username = "alice", password = "correct horse") {
  await agent.post("/api/auth/register").send({ username, password }).expect(201);
  return agent;
}
