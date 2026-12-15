import crypto from "crypto";

// Hash Password
export function getHashedPassword(password: string): string {
  const sha256 = crypto.createHash("sha256");
  const hash = sha256.update(password).digest("hex");
  return hash;
}

// Generate random authentication token
export function generateAuthToken(): string {
  return crypto.randomBytes(30).toString("hex");
}
