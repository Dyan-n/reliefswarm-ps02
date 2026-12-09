import dotenv from 'dotenv';
import crypto from 'node:crypto';
import { z } from 'zod';

dotenv.config({ quiet: true });

const EnvSchema = z.object({
  GEMINI_API_KEY: z.string().optional().default(''),
  GEMINI_MODEL: z.string().min(1).default('gemini-3.5-flash-lite'),
  MONGODB_URI: z.string().optional().default(''),
  MONGODB_DB_NAME: z.string().min(1).default('reliefswarm'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  AUTH_SECRET: z.string().optional(),
  OFFLINE_SHIFT_PIN: z.string().regex(/^\d{6}$/).optional(),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
});

const parsed = EnvSchema.parse(process.env);

/**
 * Runtime server configuration. Secrets are read strictly from environment variables
 * and fall back to ephemeral cryptographic values when unset in dev/test.
 */
export const config = {
  geminiApiKey: parsed.GEMINI_API_KEY,
  geminiModel: parsed.GEMINI_MODEL,
  mongoUri: parsed.MONGODB_URI,
  mongoDbName: parsed.MONGODB_DB_NAME,
  port: parsed.PORT,
  nodeEnv: parsed.NODE_ENV,
  authSecret:
    parsed.AUTH_SECRET && parsed.AUTH_SECRET.length >= 16
      ? parsed.AUTH_SECRET
      : crypto.randomBytes(32).toString('hex'),
  offlineShiftPin: parsed.OFFLINE_SHIFT_PIN ?? crypto.randomInt(100000, 999999).toString(),
} as const;
