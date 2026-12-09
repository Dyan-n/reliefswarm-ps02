import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from './config.js';
import { createRateLimiter } from './middleware/rateLimit.js';
import { createAuthRouter } from './routes/authRoutes.js';
import { createIntakeRouter } from './routes/intakeRoutes.js';
import { createSwarmRouter } from './routes/swarmRoutes.js';
import { SwarmStore } from './services/swarmCoordinator.js';
import type { SwarmMongoRepository } from './storage/mongoStore.js';

const LOCAL_ORIGIN_REGEX = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;
const NETLIFY_ORIGIN_REGEX = /^https:\/\/[a-z0-9-]+\.netlify\.app$/;
const VERCEL_ORIGIN_REGEX = /^https:\/\/[a-z0-9-]+\.vercel\.app$/;

function isAllowedCorsOrigin(origin: string | undefined): boolean {
  if (!origin) return true;
  if (
    LOCAL_ORIGIN_REGEX.test(origin) ||
    NETLIFY_ORIGIN_REGEX.test(origin) ||
    VERCEL_ORIGIN_REGEX.test(origin)
  ) {
    return true;
  }
  const configuredOrigins = [
    process.env.URL,
    process.env.DEPLOY_PRIME_URL,
    process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : undefined,
    process.env.VERCEL_BRANCH_URL ? `https://${process.env.VERCEL_BRANCH_URL}` : undefined,
    process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
      : undefined,
    process.env.ALLOWED_ORIGIN,
  ].filter(Boolean);
  return configuredOrigins.includes(origin);
}

/**
 * Constructs the Express app with strict Helmet CSP, origin-scoped CORS,
 * sliding-window rate limiters, and sanitized error responses.
 */
export function createApp(dbPath?: string, mongoRepo?: SwarmMongoRepository | null) {
  const app = express();
  app.set('trust proxy', 1);
  const store = new SwarmStore(dbPath, mongoRepo);

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", 'data:', 'blob:'],
          workerSrc: ["'self'", 'blob:'],
          connectSrc: [
            "'self'",
            'https://api.open-meteo.com',
            'https://flood-api.open-meteo.com',
          ],
          objectSrc: ["'none'"],
          frameAncestors: ["'none'"],
          upgradeInsecureRequests: null,
        },
      },
    })
  );
  app.use(
    '/api',
    cors({
      origin(origin, callback) {
        if (isAllowedCorsOrigin(origin)) {
          callback(null, true);
        } else {
          callback(new Error('CORS origin blocked'));
        }
      },
    })
  );
  app.use(express.json({ limit: '64kb' }));

  const authLimiter = createRateLimiter({ windowMs: 60_000, maxRequests: 40, label: 'auth' });
  const intakeLimiter = createRateLimiter({ windowMs: 60_000, maxRequests: 45, label: 'AI intake' });

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'reliefswarm-ps02',
      geminiConfigured: Boolean(config.geminiApiKey),
      geminiModel: config.geminiModel,
      database: store.getDatabaseStatus(),
    });
  });

  app.use('/api/auth', authLimiter, createAuthRouter(store));
  app.use('/api/swarm', createSwarmRouter(store));
  app.use('/api/intake', intakeLimiter, createIntakeRouter(store));

  // Production static asset serving when built (skip inside Netlify/Vercel serverless; edge CDN serves dist/)
  if (config.nodeEnv === 'production' && !process.env.NETLIFY && !process.env.VERCEL) {
    const dirname = path.dirname(fileURLToPath(import.meta.url));
    const distDir = path.resolve(dirname, '../dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  // Centralized error sanitizer (never leak stack traces to clients)
  app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    const message = err instanceof Error ? err.message : 'Internal server error';
    res.status(500).json({ error: config.nodeEnv === 'production' ? 'Internal server error' : message });
  });

  return { app, store };
}

// Start HTTP server only when executed directly (not imported by Vitest)
const isMainModule =
  process.argv[1] &&
  path.resolve(process.argv[1]).toLowerCase().endsWith(path.join('server', 'index.ts').toLowerCase());

if (isMainModule) {
  const { app, store } = createApp();
  void (async () => {
    const dbStatus = await store.initMongo();
    app.listen(config.port, () => {
      console.log(
        `ReliefSwarm API running on http://localhost:${config.port} [DB: ${dbStatus.primary} (${dbStatus.status})]`
      );
    });
  })();

  for (const sig of ['SIGINT', 'SIGTERM'] as const) {
    process.on(sig, () => {
      void store.closeAsync().finally(() => process.exit(0));
    });
  }
}
