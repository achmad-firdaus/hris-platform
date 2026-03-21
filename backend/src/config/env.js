const dotenv = require("dotenv");
const { z } = require("zod");

// Load .env exactly once at startup.
dotenv.config();

const envSchema = z.object({
  DB_HOST: z.string().min(1),
  DB_PORT: z.coerce.number().int().min(1).max(65535),
  DB_USER: z.string().min(1),
  DB_PASSWORD: z.string().min(1),
  DB_NAME: z.string().min(1),

  JWT_SECRET: z.string().min(1),
  JWT_EXPIRES_IN: z.string().min(1),
  REFRESH_TOKEN_SECRET: z.string().min(1),
  REFRESH_TOKEN_EXPIRES_IN: z.string().optional(),

  APP_PORT: z.coerce.number().int().min(1).max(65535),

  RATE_LIMIT_LOGIN_MAX: z.coerce.number().int().min(1).default(5),
  RATE_LIMIT_WRITE_MAX: z.coerce.number().int().min(1).default(30),
  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().min(1).default(60_000),
  RATE_LIMIT_REFRESH_MAX: z.coerce.number().int().min(1).default(20),
  RATE_LIMIT_SENSITIVE_GET_MAX: z.coerce.number().int().min(1).default(60),
});

const env = envSchema.safeParse(process.env);
if (!env.success) {
  // Fail fast at startup; avoid logging secrets.
  const formatted = env.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join(", ");
  throw new Error(`Invalid environment variables: ${formatted}`);
}

module.exports = env.data;

