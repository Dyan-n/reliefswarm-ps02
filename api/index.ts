import type { IncomingMessage, ServerResponse } from 'node:http';
import { createApp } from '../server/index.js';

type AppInstance = ReturnType<typeof createApp>['app'];

let cachedAppPromise: Promise<AppInstance> | null = null;

/**
 * Reuses the initialized Express app and MongoDB/SQLite pool across warm
 * Vercel Serverless Function invocations.
 */
async function getApp(): Promise<AppInstance> {
  if (!cachedAppPromise) {
    cachedAppPromise = (async () => {
      const { app, store } = createApp();
      await store.initMongo();
      return app;
    })();
  }
  return cachedAppPromise;
}

type VercelNodeRequest = IncomingMessage & {
  body?: unknown;
  _body?: boolean;
};

export default async function handler(req: VercelNodeRequest, res: ServerResponse): Promise<void> {
  const app = await getApp();

  // Restore original /api/... path cleanly from Vercel's rewrite query while preserving extra params
  const parsedUrl = new URL(req.url ?? '/', 'http://localhost');
  const rewrittenPath = parsedUrl.searchParams.get('__vercel_path');
  if (rewrittenPath !== null) {
    parsedUrl.searchParams.delete('__vercel_path');
    const remainingQuery = parsedUrl.searchParams.toString();
    const cleanSegment = rewrittenPath.replace(/^\/+/, '');
    req.url = `/api/${cleanSegment}${remainingQuery ? `?${remainingQuery}` : ''}`;
  }

  // Prevent express.json() from hanging if Vercel runtime pre-parsed the incoming stream
  if (req.body !== undefined && req._body === undefined) {
    req._body = true;
  }

  await new Promise<void>((resolve) => {
    res.once('finish', resolve);
    res.once('close', resolve);
    app(req, res);
  });
}
