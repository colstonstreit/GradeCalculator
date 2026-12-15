import type { AuthUser } from "../routes/auth";

// Fields added to every request by the auth middleware in server.ts
declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
      authToken?: string;
    }
  }
}

export {};
