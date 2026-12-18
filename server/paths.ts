import fs from "fs";
import path from "path";

/**
 * The folder holding the server's package.json, found from this file's location rather than the folder the
 * server was started from. Running from source this file is in server/; built, it's in server/dist/server/.
 */
export function findServerDir(start: string = __dirname): string {
  for (let dir = start; ; dir = path.dirname(dir)) {
    if (fs.existsSync(path.join(dir, "package.json")))
      return dir;
    if (path.dirname(dir) === dir)
      throw new Error(`No package.json found above ${start}.`);
  }
}

export const SERVER_DIR = findServerDir();
/** server/config.env: settings such as MONGO_CONN_STRING. */
export const CONFIG_FILE = path.join(SERVER_DIR, "config.env");
/** The React app's production build, which the server serves (built by `npm run build` in client/). */
export const CLIENT_BUILD_DIR = path.join(SERVER_DIR, "..", "client", "build");
