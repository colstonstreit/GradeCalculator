import dotenv from "dotenv";
import { CONFIG_FILE } from "./paths";

// Bring in environment variables.
// This lives in its own module, imported first by server.ts, because imports are hoisted:
// db/conn.ts reads MONGO_CONN_STRING as soon as it loads.
dotenv.config({ path: CONFIG_FILE, quiet: true });
