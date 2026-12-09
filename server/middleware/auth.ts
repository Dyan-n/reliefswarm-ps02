import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { config } from '../config.js';
import type { OperationalMode, Role } from '../types.js';

export interface AuthPrincipal {
  sub: string;
  displayName: string;
  role: Role;
  agency: string;
  mode: OperationalMode;
  exp: number;
}

export interface OfflineShiftLease {
  leaseToken: string;
  principal: AuthPrincipal;
  expiresAt: string;
  pinHash: string;
  salt: string;
}

declare module 'express-serve-static-core' {
  interface Request {
    principal?: AuthPrincipal;
  }
}

const SHIFT_SALT = crypto.createHash('sha256').update(config.authSecret).digest('hex').slice(0, 16);
const SHIFT_PIN_HASH = crypto.scryptSync(config.offlineShiftPin, SHIFT_SALT, 32).toString('hex');

/**
 * Verifies a 6-digit offline shift PIN using scrypt and constant-time comparison.
 */
export function verifyShiftPin(pin: string, expectedHash = SHIFT_PIN_HASH, salt = SHIFT_SALT): boolean {
  if (!/^\d{6}$/.test(pin)) return false;
  const candidate = crypto.scryptSync(pin, salt, 32);
  const target = Buffer.from(expectedHash, 'hex');
  if (candidate.length !== target.length) return false;
  return crypto.timingSafeEqual(candidate, target);
}

/**
 * Signs a compact HMAC-SHA256 bearer token (JWT-compatible 3-part format).
 */
export function signSessionToken(payload: Omit<AuthPrincipal, 'exp'>, ttlSeconds = 3600): string {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const fullPayload: AuthPrincipal = {
    ...payload,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  };
  const body = Buffer.from(JSON.stringify(fullPayload)).toString('base64url');
  const sig = crypto
    .createHmac('sha256', config.authSecret)
    .update(`${header}.${body}`)
    .digest('base64url');
  return `${header}.${body}.${sig}`;
}

/**
 * Verifies an HMAC-SHA256 session token in constant time.
 */
export function verifySessionToken(token: string): AuthPrincipal | null {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [header, body, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', config.authSecret)
    .update(`${header}.${body}`)
    .digest('base64url');

  const bufA = Buffer.from(sig);
  const bufB = Buffer.from(expectedSig);
  if (bufA.length !== bufB.length || !crypto.timingSafeEqual(bufA, bufB)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as AuthPrincipal;
    if (!parsed.exp || parsed.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

/**
 * Creates a 12-hour offline edge lease for blackout continuity (AUTH-02).
 */
export function createOfflineEdgeLease(principal: Omit<AuthPrincipal, 'exp'>): OfflineShiftLease {
  const expiresAt = new Date(Date.now() + 12 * 3600 * 1000).toISOString();
  const leaseToken = signSessionToken(principal, 12 * 3600);
  return {
    leaseToken,
    principal: { ...principal, exp: Math.floor(Date.now() / 1000) + 12 * 3600 },
    expiresAt,
    pinHash: SHIFT_PIN_HASH,
    salt: SHIFT_SALT,
  };
}

/**
 * Express middleware enforcing a valid signed bearer session.
 */
export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  const token = authHeader.slice(7).trim();
  const principal = verifySessionToken(token);
  if (!principal) {
    res.status(401).json({ error: 'Invalid or expired session token' });
    return;
  }
  req.principal = principal;
  next();
}

/**
 * Express RBAC guard enforcing least-privilege access per operational role.
 */
export function requireRole(...allowedRoles: Role[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.principal) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    if (!allowedRoles.includes(req.principal.role)) {
      res.status(403).json({
        error: `Access denied for role '${req.principal.role}'. Requires one of: ${allowedRoles.join(', ')}`,
      });
      return;
    }
    next();
  };
}
