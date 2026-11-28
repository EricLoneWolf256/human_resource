import { createHash, randomBytes } from 'node:crypto';
import { SignJWT, decodeProtectedHeader, jwtVerify } from 'jose';
import { config } from '../config.js';

const ISSUER = 'umu-hr-api';
const AUDIENCE = 'umu-hr-web';
const ACTIVE_KEY_ID = config.JWT_ACTIVE_KEY_ID;
const activeKey = new TextEncoder().encode(config.JWT_SECRET);

interface VerificationKey {
  kid: string;
  key: Uint8Array;
}

function parsePreviousKeys(): VerificationKey[] {
  const encoder = new TextEncoder();
  return config.JWT_PREVIOUS_KEYS.split(',')
    .map((entry) => entry.trim())
    .filter(Boolean)
    .flatMap((entry) => {
      const separator = entry.indexOf(':');
      if (separator < 1 || separator === entry.length - 1) return [];
      const kid = entry.slice(0, separator).trim();
      const secret = entry.slice(separator + 1).trim();
      if (!kid || secret.length < 32 || kid === ACTIVE_KEY_ID) return [];
      return [{ kid, key: encoder.encode(secret) }];
    });
}

const verificationKeys: VerificationKey[] = [
  ...parsePreviousKeys(),
  { kid: ACTIVE_KEY_ID, key: activeKey },
  { kid: 'primary', key: activeKey },
];

function candidateKeys(kid: string | undefined): Uint8Array[] {
  if (!kid) return [activeKey];
  const matches = verificationKeys.filter((entry) => entry.kid === kid);
  return (matches.length > 0 ? matches : verificationKeys).map((entry) => entry.key);
}

async function verifyToken(token: string): Promise<Record<string, unknown> | null> {
  try {
    const header = decodeProtectedHeader(token);
    if (header.alg !== 'HS256') return null;
    for (const key of candidateKeys(typeof header.kid === 'string' ? header.kid : undefined)) {
      try {
        const { payload } = await jwtVerify(token, key, {
          issuer: ISSUER,
          audience: AUDIENCE,
          algorithms: ['HS256'],
        });
        return payload;
      } catch {
        continue;
      }
    }
    return null;
  } catch {
    return null;
  }
}

export async function signAccessToken(userId: string, sessionId: string): Promise<string> {
  return new SignJWT({ sid: sessionId })
    .setProtectedHeader({ alg: 'HS256', kid: ACTIVE_KEY_ID })
    .setSubject(userId)
    .setIssuer(ISSUER)
    .setAudience(AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(config.ACCESS_TOKEN_TTL)
    .sign(activeKey);
}

export async function verifyAccessToken(
  token: string,
): Promise<{ userId: string; sessionId: string } | null> {
  const payload = await verifyToken(token);
  if (typeof payload?.sub !== 'string' || typeof payload.sid !== 'string') return null;
  return { userId: payload.sub, sessionId: payload.sid };
}

export interface MfaChallenge {
  userId: string;
  loginMarker: string;
}

export async function signMfaChallengeToken(userId: string, loginMarker: string): Promise<string> {
  return new SignJWT({ purpose: 'mfa', loginMarker })
    .setProtectedHeader({ alg: 'HS256', kid: ACTIVE_KEY_ID })
    .setSubject(userId)
    .setIssuer(ISSUER)
    .setAudience(AUDIENCE)
    .setIssuedAt()
    .setExpirationTime('5m')
    .sign(activeKey);
}

export async function verifyMfaChallengeToken(token: string): Promise<MfaChallenge | null> {
  const payload = await verifyToken(token);
  if (typeof payload?.sub !== 'string' || payload.purpose !== 'mfa' || typeof payload.loginMarker !== 'string') return null;
  return { userId: payload.sub, loginMarker: payload.loginMarker };
}

export function generateRefreshToken(): string {
  return randomBytes(48).toString('base64url');
}

export function hashRefreshToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
