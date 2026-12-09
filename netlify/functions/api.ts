import serverless from 'serverless-http';
import { createApp } from '../../server/index.js';

type ServerlessHandler = ReturnType<typeof serverless>;

let cachedPromise: Promise<ServerlessHandler> | null = null;

/**
 * Reuses the initialized Express app and database connection pool across warm
 * Netlify Function invocations (best practice for serverless MongoDB + SQLite).
 */
async function getServerlessHandler(): Promise<ServerlessHandler> {
  if (!cachedPromise) {
    cachedPromise = (async () => {
      const { app, store } = createApp();
      await store.initMongo();
      return serverless(app);
    })();
  }
  return cachedPromise;
}

export const handler = async (
  event: Record<string, unknown> & { path?: string },
  context: Record<string, unknown>
) => {
  const fn = await getServerlessHandler();
  if (typeof event.path === 'string' && event.path.startsWith('/.netlify/functions/api')) {
    event.path = event.path.replace(/^\/\.netlify\/functions\/api/, '') || '/';
  }
  return fn(event, context);
};
