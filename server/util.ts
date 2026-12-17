import crypto from "crypto";

const KEY_LENGTH = 64;

function scrypt(password: string, salt: Buffer, keyLength: number): Promise<Buffer> {
  return new Promise((resolve, reject) =>
    crypto.scrypt(password, salt, keyLength, (err, key) => (err ? reject(err) : resolve(key)))
  );
}

/**
 * Hashes a password with scrypt and a random salt. The result holds everything needed to check
 * a password against it later: "scrypt$<salt>$<hash>", both in hex.
 */
export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.randomBytes(16);
  const hash = await scrypt(password, salt, KEY_LENGTH);
  return `scrypt$${salt.toString("hex")}$${hash.toString("hex")}`;
}

/** Whether `password` matches a hash from hashPassword. Compares in constant time. */
export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [scheme, saltHex, hashHex] = stored.split("$");
  if (scheme !== "scrypt" || !saltHex || !hashHex) return false;
  const expected = Buffer.from(hashHex, "hex");
  const actual = await scrypt(password, Buffer.from(saltHex, "hex"), expected.length);
  return crypto.timingSafeEqual(actual, expected);
}

/** A random login token for the session cookie. */
export function generateAuthToken(): string {
  return crypto.randomBytes(32).toString("hex");
}

/**
 * How a token is stored. Tokens are long and random, so a fast hash is enough here (unlike passwords),
 * and someone who reads the database still can't use what they find to log in.
 */
export function hashToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}
