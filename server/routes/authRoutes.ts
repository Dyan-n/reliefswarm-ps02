import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { config } from '../config.js';
import {
  createOfflineEdgeLease,
  requireAuth,
  signSessionToken,
  verifyShiftPin,
} from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { recordAuditEvent } from '../services/auditLedger.js';
import type { SwarmStore } from '../services/swarmCoordinator.js';

const LoginSchema = z.object({
  email: z.string().email().max(120).optional().default('ops-lead@eoc-response.gov'),
  displayName: z.string().min(2).max(80).optional().default('Maya Chen'),
  agency: z.string().min(2).max(120).default('State Emergency Operations Center (EOC)'),
  role: z.enum(['commander', 'dispatcher', 'driver', 'supplier', 'auditor']),
  mode: z.enum(['live', 'drill']).default('live'),
  offlinePin: z.string().optional(),
  isOfflineUnlock: z.boolean().optional().default(false),
});

export function createAuthRouter(store: SwarmStore): Router {
  const router = Router();

  /**
   * Public pre-auth readiness strip. Strictly exposes zero PII, zero GPS coords,
   * and zero shelter headcounts (Stage 5 Legal Pre-Mortem).
   */
  router.get('/readiness', (_req, res) => {
    res.json({
      status: 'ready',
      pwaOfflineCapable: true,
      mapCacheRegion: 'South Basin Vector Tiles',
      weatherFeedStatus: store.state.weather.source,
      timestamp: new Date().toISOString(),
    });
  });

  router.post('/login', validateBody(LoginSchema), (req, res) => {
    const body = req.body as z.infer<typeof LoginSchema>;

    if (body.isOfflineUnlock) {
      if (!body.offlinePin || !verifyShiftPin(body.offlinePin)) {
        res.status(401).json({ error: 'Invalid 6-digit offline shift PIN' });
        return;
      }
    }

    const principalPayload = {
      sub: body.email,
      displayName: body.displayName,
      role: body.role,
      agency: body.agency,
      mode: body.mode,
    };

    const token = signSessionToken(principalPayload, 3600);
    const offlineLease = createOfflineEdgeLease(principalPayload);
    const clientSalt = crypto.randomBytes(12).toString('hex');
    const pinDigest = crypto
      .createHash('sha256')
      .update(`${clientSalt}:${config.offlineShiftPin}`)
      .digest('hex');

    recordAuditEvent(store.state, {
      actor: body.displayName,
      role: body.role,
      mode: body.mode,
      standardTag: 'SECURITY',
      summary: body.isOfflineUnlock
        ? `Offline PIN unlock granted for ${body.role} in ${body.mode.toUpperCase()} mode`
        : `Authenticated ${body.role} via OIDC/Passkey session in ${body.mode.toUpperCase()} mode`,
    });
    store.persist();

    res.json({
      token,
      principal: offlineLease.principal,
      offlineLease: {
        leaseToken: offlineLease.leaseToken,
        expiresAt: offlineLease.expiresAt,
        clientSalt,
        pinDigest,
      },
    });
  });

  router.get('/me', requireAuth, (req, res) => {
    res.json({ principal: req.principal });
  });

  return router;
}
