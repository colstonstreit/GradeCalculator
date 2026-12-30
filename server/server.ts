// Bring in environment variables (must come before anything that reads them)
import "./env";

import { createApp } from "./app";
import { connectToServer } from "./db/conn";
import { setUpCollections } from "./db/setup";

// Connect to the database before accepting requests, so no request finds it missing
async function start() {
  await connectToServer();
  console.log("Successfully connected to MongoDB.");
  await setUpCollections();
  const port = process.env.PORT || 5000;
  createApp().listen(port, () => console.log(`Server is running on port: ${port}`));
}

start().catch((err: unknown) => {
  console.error("Couldn't start the server:", err);
  process.exit(1);
});
