import path from "path";
import { describe, expect, it } from "vitest";
import { CLIENT_BUILD_DIR, CONFIG_FILE, SERVER_DIR, findServerDir } from "./paths";

describe("findServerDir", () => {
  it("finds the server folder from source and from the build output", () => {
    expect(findServerDir(__dirname)).toBe(__dirname);
    expect(findServerDir(path.join(__dirname, "dist", "server"))).toBe(__dirname);
  });

  it("places the config file and client build relative to it", () => {
    expect(SERVER_DIR).toBe(__dirname);
    expect(CONFIG_FILE).toBe(path.join(__dirname, "config.env"));
    expect(CLIENT_BUILD_DIR).toBe(path.join(__dirname, "..", "client", "build"));
  });
});
