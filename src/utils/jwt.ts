import jwt, { SignOptions } from 'jsonwebtoken';

export interface TokenPayload {
  sub: string;
  userId: string;
  email?: string;
}

export function generateAccessToken(userId: string, email?: string): string {
  const payload: TokenPayload = { sub: userId, userId };
  if (email) payload.email = email;

  const options: SignOptions = {
    expiresIn: (process.env.JWT_EXPIRES_IN || '7d') as jwt.SignOptions['expiresIn'],
  };

  return jwt.sign(payload, process.env.JWT_SECRET!, options);
}

export function generateRefreshToken(userId: string): string {
  const options: SignOptions = {
    expiresIn: (process.env.JWT_REFRESH_EXPIRES_IN || '30d') as jwt.SignOptions['expiresIn'],
  };

  return jwt.sign({ sub: userId, userId }, process.env.JWT_REFRESH_SECRET!, options);
}

export function verifyAccessToken(token: string): TokenPayload | null {
  try {
    return jwt.verify(token, process.env.JWT_SECRET!) as TokenPayload;
  } catch {
    return null;
  }
}

export function verifyRefreshToken(token: string): TokenPayload | null {
  try {
    return jwt.verify(token, process.env.JWT_REFRESH_SECRET!) as TokenPayload;
  } catch {
    return null;
  }
}

export function generateTokens(userId: string, email?: string) {
  return {
    accessToken: generateAccessToken(userId, email),
    refreshToken: generateRefreshToken(userId),
  };
}
