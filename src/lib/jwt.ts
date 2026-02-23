import jwt from "jsonwebtoken";

export interface JwtPayload {
  userId: number;
  email: string;
  role: string;
}

const DEFAULT_EXPIRES_IN_SECONDS = 7 * 24 * 60 * 60; // 7 days

export function signToken(
  payload: JwtPayload,
  secret: string,
  expiresInSeconds: number = DEFAULT_EXPIRES_IN_SECONDS
): string {
  return jwt.sign(payload, secret, { expiresIn: expiresInSeconds });
}

export function verifyToken(token: string, secret: string): JwtPayload {
  const decoded = jwt.verify(token, secret) as JwtPayload;
  if (typeof decoded.userId !== "number" || typeof decoded.email !== "string" || typeof decoded.role !== "string") {
    throw new Error("Invalid token payload");
  }
  return decoded;
}
