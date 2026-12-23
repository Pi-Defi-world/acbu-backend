import dotenv from "dotenv";
import path from "path";
import { z } from "zod";
import { parseCorsOrigins } from "./corsOrigins";

// Load dotenv files in proper order, avoiding .env.local in test environments
const nodeEnv = process.env.NODE_ENV || "development";
const isTest = nodeEnv === "test";

// Files to load, in order (later files override earlier ones)
const envFiles = [
  ".env",
  ...(isTest ? [] : [".env.local"]),
  `.env.${nodeEnv}`,
  ...(isTest ? [] : [`.env.${nodeEnv}.local`]),
];

envFiles.forEach((file) => {
  const filePath = path.resolve(process.cwd(), file);
  dotenv.config({ path: filePath, override: false });
});

const envSchema = z.object({
  NODE_ENV: z.string().default("development"),
  WEBHOOK_SIGNATURE_BYPASS: z.string().optional(),
  WEBHOOK_TIMESTAMP_TOLERANCE_MS: z.coerce.number().int().positive().default(300000),
  PORT: z.coerce.number().int().positive().max(65535).default(5000),
  API_VERSION: z.string().default("v1"),
  DATABASE_URL: z.string().min(1),
  DATABASE_URL_REPLICA: z.string().optional(),
  MONGODB_URI: z.string().min(1),
  RABBITMQ_URL: z.string().min(1),
  JWT_SECRET: z.string().min(32, "JWT_SECRET must be at least 32 characters"),
  CHALLENGE_TOKEN_SECRET: z.string().min(32).optional(),
  PRISMA_ACCELERATE_URL: z.string().optional(),
  JWT_EXPIRES_IN: z.string().default("7d"),
  JWT_CLOCK_TOLERANCE_SECONDS: z.coerce.number().int().nonnegative().default(30),
  API_KEY_SALT: z.string().default(""),
  ADMIN_API_KEY: z.string().optional(),
  ADMIN_API_KEYS: z.string().optional(),
  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(60000),
  RATE_LIMIT_MAX_REQUESTS: z.coerce.number().int().positive().default(100),
  AUTH_RATE_LIMIT_WINDOW_MS: z.coerce
    .number()
    .int()
    .positive()
    .default(15 * 60 * 1000),
  AUTH_RATE_LIMIT_MAX_REQUESTS: z.coerce.number().int().positive().default(10),
  ADMIN_RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(60000),
  ADMIN_RATE_LIMIT_MAX_REQUESTS: z.coerce.number().int().positive().default(30),
  RATE_LIMIT_FALLBACK_MAX_REQUESTS: z.coerce.number().int().positive().default(20),
  RATE_LIMIT_CIRCUIT_BREAKER_THRESHOLD: z.coerce.number().int().positive().default(5),
  RATE_LIMIT_CIRCUIT_BREAKER_COOLDOWN_MS: z.coerce.number().int().positive().default(60000),
  MAX_SIGNIN_ATTEMPTS: z.coerce.number().int().positive().default(5),
  SIGNIN_LOCKOUT_DURATION_MS: z.coerce
    .number()
    .int()
    .positive()
    .default(15 * 60 * 1000),
  PII_ENCRYPTION_KEY: z
    .string()
    .length(64, "PII_ENCRYPTION_KEY must be exactly 64 hex characters (32 bytes)")
    .regex(/^[0-9a-fA-F]+$/, "PII_ENCRYPTION_KEY must be a hex string")
    .optional(),
  OPENAI_API_KEY: z.string().optional(),
  OPENAI_ORG_MONTHLY_BUDGET_USD: z.coerce.number().nonnegative().default(50),
  OPENAI_MAX_TOKENS_PER_REQUEST: z.coerce.number().int().positive().default(2000),
  LOG_LEVEL: z
    .string()
    .trim()
    .toLowerCase()
    .pipe(z.enum(["error", "warn", "info", "http", "verbose", "debug", "silly"]))
    .default("info"),
  LOG_LEVEL_CONSOLE: z.string().optional(),
  LOG_LEVEL_FILE: z.string().optional(),
  LOG_FILE: z.string().default("logs/app.log"),
  BUSINESS_TIMEZONE: z.string().default("Africa/Lagos"),
  USDC_ISSUER_TESTNET: z.string().trim().min(1).optional(),
  USDC_ISSUER_MAINNET: z.string().trim().min(1).optional(),
  STELLAR_TREASURY_ACCOUNT_ID: z.string().trim().min(1).optional(),
  TESTNET_CUSTODIAL_BOOTSTRAP: z.string().default("xlm"),
  CORS_ORIGIN: z.string().optional(),
  CDN_URL: z.string().url().optional(),

  // AB-052 (#1002): Stellar fee configuration. These were read by
  // `config.stellar.*` but never declared here, so Zod stripped them from
  // `parsed.data` and every consumer observed `undefined` — `getBaseFee()`
  // returned the literal string "undefined" whenever dynamic fees were off
  // (the default) and `TransactionBuilder.build()` then threw
  // "[BigNumber Error] Not a number: undefined". The documented defaults in
  // ENV_VARS.md were never actually applied. Same class of bug as AB-045.
  /** Base transaction fee in stroops used as fallback when dynamic fetch is disabled or fails. */
  STELLAR_BASE_FEE_STROOPS: z.coerce.number().int().positive().default(100),
  /** Minimum total fee per Soroban transaction in stroops, to prevent underpricing. */
  STELLAR_SOROBAN_MIN_FEE_STROOPS: z.coerce.number().int().positive().default(5000),
  /** Maximum total fee per Soroban transaction in stroops (base + resource fees). */
  STELLAR_SOROBAN_MAX_FEE_STROOPS: z.coerce.number().int().positive().default(10_000_000),
  // AB-052: surge buffer + ceiling for classic (non-Soroban) payment fees. The
  // buffer is applied on top of the live network base fee so a fee increase
  // between building and submitting a payment does not reject the transaction.
  /** Buffer added on top of the live base fee, in basis points. Default 2000 = +20%. */
  STELLAR_FEE_SURGE_BUFFER_BPS: z.coerce.number().int().min(0).max(10_000).default(2000),
  /** Hard ceiling for a single payment fee, in stroops. Default 1,000,000 = 0.1 XLM. */
  STELLAR_MAX_PAYMENT_FEE_STROOPS: z.coerce.number().int().positive().default(1_000_000),
  /** When true, the base fee is read live from Horizon instead of using STELLAR_BASE_FEE_STROOPS. */
  STELLAR_USE_DYNAMIC_FEES: z
    .string()
    .toLowerCase()
    .pipe(z.enum(["true", "false"]))
    .default("false"),

  // B-063 / AB-025: Fail-open controls for OpenAI degradation scenarios.
  // Defaults to "false" (fail-closed) so KYC/moderation checks reject unverified requests during degradation.
  OPENAI_FAIL_OPEN_ENABLED: z
    .string()
    .toLowerCase()
    .pipe(z.enum(["true", "false"]))
    .default("false"),
  OPENAI_FAIL_OPEN_TIMEOUT_MS: z.coerce.number().int().positive().default(2000),
  OPENAI_FAIL_OPEN_MAX_RETRIES: z.coerce.number().int().nonnegative().default(2),
  OPENAI_FAIL_OPEN_RETRY_BASE_MS: z.coerce.number().int().positive().default(500),

  // #402: Startup database connection retry with exponential backoff + jitter.
  // Jitter de-synchronises reconnecting instances to avoid a thundering herd on
  // the database connection slots after a shared outage/crash.
  DB_CONNECT_MAX_RETRIES: z.coerce.number().int().min(1).default(8),
  DB_CONNECT_BASE_BACKOFF_MS: z.coerce.number().int().min(1).default(250),
  DB_CONNECT_MAX_BACKOFF_MS: z.coerce.number().int().min(1).default(10000),

  // #381: WAL backup configuration guard.
  // Set to "true" once WAL archiving / continuous backup is enabled on the
  // database host (e.g. pgBackRest, Barman, AWS RDS automated backups, Supabase
  // PITR, or any provider that streams WAL segments off-host).
  // The app refuses to start in production until this is explicitly acknowledged.
  PG_WAL_BACKUP_CONFIGURED: z
    .string()
    .toLowerCase()
    .pipe(z.enum(["true", "false"]))
    .default("false"),
  // Human-readable label used in boot logs (e.g. "pgbackrest", "rds-automated", "supabase-pitr").
  PG_WAL_BACKUP_PROVIDER: z.string().optional(),

  // #436: Memory leak detection thresholds.
  // MEMORY_LEAK_THRESHOLD_PCT — warn when heapUsed crosses this % of heap_size_limit (default 85).
  // MEMORY_CHECK_INTERVAL_MS  — how often to sample heap usage (default 30 000 ms).
  // HEAP_DUMP_DIR             — directory for .heapsnapshot files written on critical heap pressure.
  MEMORY_LEAK_THRESHOLD_PCT: z.coerce.number().int().min(50).max(99).default(85),
  MEMORY_CHECK_INTERVAL_MS: z.coerce.number().int().min(1000).default(30000),
  HEAP_DUMP_DIR: z.string().default("./heapdumps"),

  // #383: Prisma migration history must survive replica promotion.
  // Set to "true" only after verifying that `_prisma_migrations` is included in
  // the database replication/failover strategy. Otherwise `migrate deploy` can
  // re-apply migrations or fail after a read replica is promoted.
  PRISMA_MIGRATION_HISTORY_REPLICATED: z
    .string()
    .toLowerCase()
    .pipe(z.enum(["true", "false"]))
    .default("false"),

  BULK_TRANSFER_CHUNK_SIZE: z.coerce.number().int().positive().default(100),
  BULK_TRANSFER_MAX_FILE_SIZE_BYTES: z.coerce.number().int().positive().default(10485760),

  // Notifications (email / SMS)
  // AB-045 (#995): the weekly weight-drift audit job addresses its report to
  // `config.notification.alertEmail`, which is populated from this variable.
  // The key was never declared in the schema, so Zod stripped it from the
  // parsed env and the audit email silently never sent. Declared here as an
  // optional, trimmed, comma-separated admin distribution list.
  NOTIFICATION_ALERT_EMAIL: z.string().trim().optional(),

  // ---------------------------------------------------------------------------
  // Previously-undeclared variables
  // ---------------------------------------------------------------------------
  // Every key below was read from the parsed env (i.e. `env.FOO`) but was never
  // declared here. Zod strips undeclared keys, so each of these was silently
  // `undefined` at runtime, and because the read failed to type-check its type
  // fell back to `any` -- which also suppressed type-checking in every consumer
  // downstream. This is the same defect class as AB-045 above, at scale.
  //
  // Defaults below are taken from the values already documented in ENV_VARS.md,
  // .env.example and docs/fees.md; nothing here is newly invented. Where a
  // default was not documented the key is declared `.optional()` so the value
  // stays `undefined` exactly as before, with the fallback left in the config
  // object below (or in src/config/limits.ts for the LIMIT_* keys).

  // Stellar chain
  STELLAR_NETWORK: z.string().default("testnet"),
  STELLAR_HORIZON_URL: z.string().optional(),
  STELLAR_SOROBAN_RPC_URL: z.string().optional(),
  STELLAR_SECRET_KEY: z.string().optional(),
  // W11-AUD-006: comma-separated Horizon / Soroban RPC endpoint pools used for
  // automatic failover. The primary URL above remains the first entry in the pool.
  STELLAR_HORIZON_URLS: z.string().optional(),
  STELLAR_SOROBAN_RPC_URLS: z.string().optional(),
  STELLAR_RPC_CIRCUIT_BREAKER_THRESHOLD: z.coerce.number().int().positive().default(3),
  STELLAR_RPC_CIRCUIT_BREAKER_COOLDOWN_MS: z.coerce.number().int().positive().default(30000),
  STELLAR_RPC_REQUEST_TIMEOUT_MS: z.coerce.number().int().positive().default(10000),
  STELLAR_NATIVE_ASSET_CODE: z.string().optional(),
  // These four are fallbacks for one another; `config.stellar.activationAmount`
  // applies the "1" default and validates it, so they stay plain strings here.
  WALLET_ACTIVATION_AMOUNT: z.string().optional(),
  WALLET_ACTIVATION_NATIVE: z.string().optional(),
  WALLET_ACTIVATION_XLM: z.string().optional(),
  STELLAR_MIN_BALANCE: z.string().optional(),
  WALLET_ACTIVATION_STRATEGY: z.string().default("create_account_native"),

  // USDC / FX
  USDC_ASSET_CODE_MAINNET: z.string().default("USDC"),
  USDC_ASSET_CODE_TESTNET: z.string().default("USDC"),
  USDC_XLM_SLIPPAGE_BPS: z.coerce.number().int().nonnegative().default(50),
  EXCHANGERATE_API_BASE_URL: z.string().optional(),
  EXCHANGERATE_API_KEY: z.string().optional(),

  // Reserve ratios (docs/fees.md, ENV_VARS.md)
  RESERVE_MIN_RATIO: z.coerce.number().positive().default(1.02),
  RESERVE_TARGET_RATIO: z.coerce.number().positive().default(1.05),
  RESERVE_ALERT_THRESHOLD: z.coerce.number().positive().default(1.02),
  RESERVE_DRIFT_THRESHOLD_PCT: z.coerce.number().nonnegative().default(1),

  // Oracle
  ORACLE_CIRCUIT_BREAKER_THRESHOLD: z.coerce.number().positive().default(0.1),
  ORACLE_EMERGENCY_THRESHOLD: z.coerce.number().positive().default(0.05),
  ORACLE_MAX_DEVIATION_PER_UPDATE: z.coerce.number().positive().default(0.05),
  ORACLE_UPDATE_INTERVAL_HOURS: z.coerce.number().int().positive().default(6),

  // Redis
  REDIS_URL: z.string().optional(),
  REDIS_PASSWORD: z.string().optional(),
  REDIS_SENTINELS: z.string().optional(),
  REDIS_SENTINEL_NAME: z.string().optional(),
  REDIS_MAX_RETRIES_PER_REQUEST: z.coerce.number().int().nonnegative().default(3),
  REDIS_READONLY_RETRY_ATTEMPTS: z.coerce.number().int().nonnegative().default(3),
  REDIS_READONLY_RETRY_DELAY_MS: z.coerce.number().int().nonnegative().default(100),

  // S3 / object storage
  S3_ACCESS_KEY_ID: z.string().optional(),
  S3_SECRET_ACCESS_KEY: z.string().optional(),
  S3_REGION: z.string().optional(),
  S3_BUCKET: z.string().optional(),
  S3_ENDPOINT: z.string().optional(),
  S3_DOWNLOAD_URL_TTL_SECONDS: z.coerce.number().int().positive().default(300),
  S3_UPLOAD_URL_TTL_SECONDS: z.coerce.number().int().positive().default(900),
  S3_SCAN_WEBHOOK_SECRET: z.string().optional(),

  // AWS / SES
  AWS_ACCESS_KEY_ID: z.string().optional(),
  AWS_SECRET_ACCESS_KEY: z.string().optional(),
  AWS_REGION: z.string().optional(),
  AWS_SES_REGION: z.string().optional(),

  // Soroban contract addresses
  CONTRACT_BURNING: z.string().optional(),
  CONTRACT_ESCROW: z.string().optional(),
  CONTRACT_LENDING_POOL: z.string().optional(),
  CONTRACT_MINTING: z.string().optional(),
  CONTRACT_ORACLE: z.string().optional(),
  CONTRACT_RESERVE_TRACKER: z.string().optional(),
  CONTRACT_SAVINGS_VAULT: z.string().optional(),

  // Email / SMS
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().int().positive().max(65535).default(587),
  SMTP_SECURE: z
    .string()
    .toLowerCase()
    .pipe(z.enum(["true", "false"]))
    .default("false"),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  SMTP_MAX_CONNECTIONS: z.coerce.number().int().positive().default(5),
  SMTP_MAX_MESSAGES: z.coerce.number().int().positive().default(100),
  SENDGRID_API_KEY: z.string().optional(),
  NOTIFICATION_EMAIL_PROVIDER: z.string().default("log"),
  NOTIFICATION_SMS_PROVIDER: z.string().default("log"),
  NOTIFICATION_FROM_EMAIL: z.string().optional(),

  // Twilio
  TWILIO_ACCOUNT_SID: z.string().optional(),
  TWILIO_AUTH_TOKEN: z.string().optional(),
  TWILIO_FROM_NUMBER: z.string().optional(),

  // Payment providers
  FLUTTERWAVE_BASE_URL: z.string().optional(),
  FLUTTERWAVE_SECRET_KEY: z.string().optional(),
  FLUTTERWAVE_PUBLIC_KEY: z.string().optional(),
  FLUTTERWAVE_ENCRYPTION_KEY: z.string().optional(),
  FLUTTERWAVE_WEBHOOK_SECRET: z.string().optional(),
  PAYSTACK_BASE_URL: z.string().optional(),
  PAYSTACK_SECRET_KEY: z.string().optional(),
  MTN_MOMO_BASE_URL: z.string().optional(),
  MTN_MOMO_API_KEY: z.string().optional(),
  MTN_MOMO_API_USER_ID: z.string().optional(),
  MTN_MOMO_SUBSCRIPTION_KEY: z.string().optional(),
  MTN_MOMO_TARGET_ENVIRONMENT: z.string().optional(),

  // Voice / telephony, webhooks
  AFRICAS_TALKING_USERNAME: z.string().optional(),
  AFRICAS_TALKING_API_KEY: z.string().optional(),
  // Auth brute-force protection
  AUTH_BRUTE_MAX_ATTEMPTS: z.coerce.number().int().positive().default(5),
  AUTH_BRUTE_LOCKOUT_MS: z.coerce.number().int().positive().default(900000),
  CAPTCHA_SECRET: z.string().optional(),
  CAPTCHA_ENFORCEMENT: z
    .string()
    .toLowerCase()
    .pipe(z.enum(["off", "optional", "strict"]))
    .default("optional"),
  MINT_CONFIRMATION_SECRET: z.string().optional(),
  LICENSED_JURISDICTIONS: z.string().default("RWA"),
  JURISDICTION_ENFORCE: z
    .string()
    .toLowerCase()
    .pipe(z.enum(["true", "false"]))
    .default("false"),
  KYC_OPERATING_MODEL: z
    .string()
    .toLowerCase()
    .pipe(z.enum(["direct", "partner"]))
    .default("direct"),
  WEBHOOK_URL: z.string().optional(),
  WEBHOOK_SECRET: z.string().optional(),
  BILLS_WEBHOOK_SECRET: z.string().optional(),

  // Comma-separated / JSON config blobs. Parsed in the config object below, so
  // they stay strings here.
  CURRENCY_CENTRAL_BANK_URLS: z.string().optional(),
  FINTECH_CURRENCY_PROVIDERS: z.string().optional(),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  const messages = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("\n");
  throw new Error(`Invalid environment variables:\n${messages}`);
}

const isJestTest =
  typeof (globalThis as any).jest !== "undefined" || process.env.JEST_WORKER_ID !== undefined;

if (parsed.data.NODE_ENV === "production" && !isJestTest && !parsed.data.PRISMA_ACCELERATE_URL) {
  throw new Error("Missing required environment variable: PRISMA_ACCELERATE_URL");
}

// #630: JWT_SECRET must not be the documented .env.example placeholder in production.
const JWT_SECRET_EXAMPLE_VALUES = ["dev-jwt-secret-change-me", "change-me-in-production"];
if (
  parsed.data.NODE_ENV === "production" &&
  !isJestTest &&
  JWT_SECRET_EXAMPLE_VALUES.includes(parsed.data.JWT_SECRET)
) {
  throw new Error(
    "JWT_SECRET is set to a documented example/placeholder value — generate a unique secret before deploying to production.",
  );
}

// #632: CHALLENGE_TOKEN_SECRET must be explicit in production so a leaked
// JWT_SECRET does not also compromise the 2FA challenge-token trust boundary.
if (parsed.data.NODE_ENV === "production" && !isJestTest && !parsed.data.CHALLENGE_TOKEN_SECRET) {
  throw new Error(
    "Missing required environment variable: CHALLENGE_TOKEN_SECRET (must be set explicitly in production, distinct from JWT_SECRET)",
  );
}

// #632: CHALLENGE_TOKEN_SECRET and JWT_SECRET must be distinct in production
if (
  parsed.data.NODE_ENV === "production" &&
  parsed.data.CHALLENGE_TOKEN_SECRET === parsed.data.JWT_SECRET
) {
  throw new Error(
    "CHALLENGE_TOKEN_SECRET must be distinct from JWT_SECRET in production to maintain 2FA trust boundary",
  );
}

// #751: USDC issuers required in production only — relaxed for local dev/test so .env.local boots without them
if (parsed.data.NODE_ENV === "production" && !isJestTest && !parsed.data.USDC_ISSUER_TESTNET) {
  throw new Error("Missing required environment variable: USDC_ISSUER_TESTNET");
}
if (parsed.data.NODE_ENV === "production" && !isJestTest && !parsed.data.USDC_ISSUER_MAINNET) {
  throw new Error("Missing required environment variable: USDC_ISSUER_MAINNET");
}

// AB-024: PII_ENCRYPTION_KEY must be set in production. Without it, sensitive
// fields (KYC payloads, Stellar secret material) would be stored in plaintext,
// violating the encryption-at-rest requirement.
if (parsed.data.NODE_ENV === "production" && !isJestTest && !parsed.data.PII_ENCRYPTION_KEY) {
  throw new Error(
    "Missing required environment variable: PII_ENCRYPTION_KEY (must be a 64-character hex string). " +
      "Generate one with: node -e \"console.log(require('crypto').randomBytes(32).toString('hex'))\"",
  );
}

const s3ScanWebhookSecret = process.env.S3_SCAN_WEBHOOK_SECRET?.trim() || "change-me-in-production";

if (
  parsed.data.NODE_ENV === "production" &&
  !isJestTest &&
  s3ScanWebhookSecret === "change-me-in-production"
) {
  throw new Error("Missing required environment variable: S3_SCAN_WEBHOOK_SECRET");
}
// #382: Fintech partner keys must never be absent in production — an empty
// Authorization header would be silently accepted by axios and only fail at
// the first live API call, making the error hard to trace.  Fail at boot
// instead so a misconfigured deployment is caught before it reaches traffic.
if (parsed.data.NODE_ENV === "production" && !isJestTest) {
  const missingFintechKeys: string[] = [];
  if (!process.env.FLUTTERWAVE_SECRET_KEY) missingFintechKeys.push("FLUTTERWAVE_SECRET_KEY");
  if (!process.env.FLUTTERWAVE_WEBHOOK_SECRET)
    missingFintechKeys.push("FLUTTERWAVE_WEBHOOK_SECRET");
  if (!process.env.PAYSTACK_SECRET_KEY) missingFintechKeys.push("PAYSTACK_SECRET_KEY");
  if (!process.env.BILLS_WEBHOOK_SECRET) missingFintechKeys.push("BILLS_WEBHOOK_SECRET");
  if (missingFintechKeys.length > 0) {
    throw new Error(
      `Missing or placeholder required fintech API keys in production: ${missingFintechKeys.join(", ")}. ` +
        "Inject valid API keys via environment variables — never commit them to source control. " +
        "Rotate any key that may have been exposed before redeploying.",
    );
  }
}

const env = parsed.data;

// Fail closed when webhook signature bypass is enabled outside an explicit test profile.
const BYPASS_TRUTHY_VALUES = new Set(["true", "1", "yes", "on"]);
const WEBHOOK_BYPASS_TEST_PROFILES = new Set(["test", "testing", "ci"]);
function isWebhookSignatureBypassEnabled(rawValue: unknown): boolean {
  return typeof rawValue === "string" && BYPASS_TRUTHY_VALUES.has(rawValue.trim().toLowerCase());
}
const webhookBypassEnabled = isWebhookSignatureBypassEnabled(env.WEBHOOK_SIGNATURE_BYPASS);
const profile = env.NODE_ENV.trim().toLowerCase();
if (webhookBypassEnabled && !WEBHOOK_BYPASS_TEST_PROFILES.has(profile)) {
  throw new Error(
    "WEBHOOK_SIGNATURE_BYPASS is enabled outside an explicit test profile. " +
      "Refusing to start: webhook signature verification must not be bypassed.",
  );
}

// Runtime production assertion also checks deployment-specific environment markers.
for (const signal of [
  env.NODE_ENV,
  process.env.NODE_ENV,
  process.env.APP_ENV,
  process.env.ENVIRONMENT,
]) {
  if (
    typeof signal === "string" &&
    signal.trim().toLowerCase() === "production" &&
    webhookBypassEnabled
  ) {
    throw new Error("WEBHOOK_SIGNATURE_BYPASS must never be enabled in production.");
  }
}

// Placeholder/example values that must not be used as real API keys.
const PLACEHOLDER_KEY_PATTERNS = [
  /^\s*$/, // empty or whitespace-only
  /change.?me/i,
  /your[-_].*key/i,
  /example/i,
  /placeholder/i,
  // Common .env.example description strings (e.g. "Flutterwave secret key")
  /^[A-Z][a-z]+ [A-Z]?[a-z]+ (key|secret|id)$/i,
  /^MTN MoMo /i,
];

/**
 * Returns true if the given value is absent or looks like a placeholder string
 * that should not be used as a real API key.
 */
export function isPlaceholderKey(value: string | null | undefined): boolean {
  if (value == null || value.trim() === "") return true;
  const trimmed = value.trim();
  return PLACEHOLDER_KEY_PATTERNS.some((pattern) => pattern.test(trimmed));
}

export const config = {
  nodeEnv: env.NODE_ENV,
  isTest: env.NODE_ENV === "test",
  isProduction: profile === "production",
  port: env.PORT,
  apiVersion: env.API_VERSION,
  databaseUrl: env.DATABASE_URL,
  databaseUrlReplica: env.DATABASE_URL_REPLICA,
  prismaAccelerateUrl: env.PRISMA_ACCELERATE_URL,
  mongodbUri: env.MONGODB_URI,
  rabbitmqUrl: env.RABBITMQ_URL,
  jwtSecret: env.JWT_SECRET,
  challengeTokenSecret: env.CHALLENGE_TOKEN_SECRET || env.JWT_SECRET,
  jwtExpiresIn: env.JWT_EXPIRES_IN,
  jwtClockToleranceSeconds: env.JWT_CLOCK_TOLERANCE_SECONDS,
  apiKeySalt: env.API_KEY_SALT,
  adminApiKey: env.ADMIN_API_KEY,
  adminApiKeys: ((): Array<{ id: string; key: string }> => {
    const keys: Array<{ id: string; key: string }> = [];
    if (env.ADMIN_API_KEYS) {
      env.ADMIN_API_KEYS.split(",")
        .map((k) => k.trim())
        .filter(Boolean)
        .forEach((entry, idx) => {
          if (entry.includes(":")) {
            const [id, key] = entry.split(":", 2);
            if (key && key.trim()) keys.push({ id: id.trim(), key: key.trim() });
          } else {
            keys.push({ id: `admin_${idx + 1}`, key: entry });
          }
        });
    }
    if (env.ADMIN_API_KEY && env.ADMIN_API_KEY.trim()) {
      const singleKey = env.ADMIN_API_KEY.trim();
      if (!keys.some((k) => k.key === singleKey)) {
        keys.push({ id: "default_admin", key: singleKey });
      }
    }
    return keys;
  })(),
  rateLimitWindowMs: env.RATE_LIMIT_WINDOW_MS,
  rateLimitMaxRequests: env.RATE_LIMIT_MAX_REQUESTS,
  authRateLimitWindowMs: env.AUTH_RATE_LIMIT_WINDOW_MS,
  authRateLimitMaxRequests: env.AUTH_RATE_LIMIT_MAX_REQUESTS,
  adminRateLimitWindowMs: env.ADMIN_RATE_LIMIT_WINDOW_MS,
  adminRateLimitMaxRequests: env.ADMIN_RATE_LIMIT_MAX_REQUESTS,
  maxSigninAttempts: env.MAX_SIGNIN_ATTEMPTS,
  signinLockoutDurationMs: env.SIGNIN_LOCKOUT_DURATION_MS,

  // Rate Limiting Fallback (during cache outages)
  rateLimitFallbackMaxRequests: env.RATE_LIMIT_FALLBACK_MAX_REQUESTS,
  rateLimitCircuitBreakerThreshold: env.RATE_LIMIT_CIRCUIT_BREAKER_THRESHOLD,
  rateLimitCircuitBreakerCooldownMs: env.RATE_LIMIT_CIRCUIT_BREAKER_COOLDOWN_MS,

  // Redis cache (Sentinel / standalone)
  redis: {
    url: env.REDIS_URL?.trim() || undefined,
    sentinels: (() => {
      const raw = env.REDIS_SENTINELS || "";
      if (!raw) return [];
      return raw
        .split(",")
        .map((entry) => entry.trim())
        .filter(Boolean)
        .map((entry) => {
          const [host, port] = entry.split(":");
          return {
            host,
            port: parseInt(port || "26379", 10),
          };
        });
    })(),
    sentinelName: env.REDIS_SENTINEL_NAME,
    password: env.REDIS_PASSWORD,
    maxRetriesPerRequest: env.REDIS_MAX_RETRIES_PER_REQUEST,
    readonlyRetryAttempts: env.REDIS_READONLY_RETRY_ATTEMPTS,
    readonlyRetryDelayMs: env.REDIS_READONLY_RETRY_DELAY_MS,
  },

  // Logging
  logLevel: env.LOG_LEVEL,
  // Per-transport levels keep debug noise out of production aggregators (#398).
  logConsoleLevel:
    env.LOG_LEVEL_CONSOLE ?? (env.NODE_ENV === "production" ? "info" : env.LOG_LEVEL),
  logFileLevel: env.LOG_LEVEL_FILE ?? (env.NODE_ENV === "production" ? "info" : env.LOG_LEVEL),
  logFile: env.LOG_FILE,

  // Business calendar timezone for salary runs and withdrawal windows (#408)
  businessTimeZone: env.BUSINESS_TIMEZONE,

  // Fintech APIs
  flutterwave: {
    publicKey: isPlaceholderKey(env.FLUTTERWAVE_PUBLIC_KEY)
      ? ""
      : env.FLUTTERWAVE_PUBLIC_KEY!.trim(),
    secretKey: isPlaceholderKey(env.FLUTTERWAVE_SECRET_KEY)
      ? ""
      : env.FLUTTERWAVE_SECRET_KEY!.trim(),
    encryptionKey: isPlaceholderKey(env.FLUTTERWAVE_ENCRYPTION_KEY)
      ? ""
      : env.FLUTTERWAVE_ENCRYPTION_KEY!.trim(),
    webhookSecret: isPlaceholderKey(env.FLUTTERWAVE_WEBHOOK_SECRET)
      ? ""
      : env.FLUTTERWAVE_WEBHOOK_SECRET!.trim(),
    baseUrl: env.FLUTTERWAVE_BASE_URL,
  },
  paystack: {
    secretKey: isPlaceholderKey(env.PAYSTACK_SECRET_KEY) ? "" : env.PAYSTACK_SECRET_KEY!.trim(),
    baseUrl: env.PAYSTACK_BASE_URL,
  },
  // BE-001: HMAC secret for /v1/webhooks/bills/:provider signature verification.
  bills: {
    webhookSecret: isPlaceholderKey(env.BILLS_WEBHOOK_SECRET)
      ? ""
      : env.BILLS_WEBHOOK_SECRET!.trim(),
  },
  mtnMomo: {
    subscriptionKey: isPlaceholderKey(env.MTN_MOMO_SUBSCRIPTION_KEY)
      ? ""
      : env.MTN_MOMO_SUBSCRIPTION_KEY!.trim(),
    apiUserId: isPlaceholderKey(env.MTN_MOMO_API_USER_ID) ? "" : env.MTN_MOMO_API_USER_ID!.trim(),
    apiKey: isPlaceholderKey(env.MTN_MOMO_API_KEY) ? "" : env.MTN_MOMO_API_KEY!.trim(),
    baseUrl:
      env.MTN_MOMO_BASE_URL ||
      (env.MTN_MOMO_TARGET_ENVIRONMENT === "production"
        ? "https://momodeveloper.mtn.com"
        : "https://sandbox.momodeveloper.mtn.com"),
    targetEnvironment: env.MTN_MOMO_TARGET_ENVIRONMENT,
  },
  s3: {
    region: env.AWS_REGION || env.S3_REGION || "us-east-1",
    bucket: env.S3_BUCKET?.trim() || undefined,
    endpoint: env.S3_ENDPOINT,
    accessKeyId: env.AWS_ACCESS_KEY_ID || env.S3_ACCESS_KEY_ID,
    secretAccessKey: env.AWS_SECRET_ACCESS_KEY || env.S3_SECRET_ACCESS_KEY,
    uploadUrlTtlSeconds: env.S3_UPLOAD_URL_TTL_SECONDS,
    downloadUrlTtlSeconds: env.S3_DOWNLOAD_URL_TTL_SECONDS,
    scanWebhookSecret: env.S3_SCAN_WEBHOOK_SECRET,
  },
  fintech: {
    currencyProviders: ((): Record<string, string> => {
      const raw = env.FINTECH_CURRENCY_PROVIDERS;
      if (raw) {
        try {
          if (raw.startsWith("{")) return JSON.parse(raw) as Record<string, string>;
          return Object.fromEntries(
            raw.split(",").map((p) => {
              const [k, v] = p.split("=").map((s) => s.trim());
              return [k, v];
            }),
          );
        } catch {
          /* ignore */
        }
      }
      return {
        NGN: "paystack",
        KES: "flutterwave",
        RWF: "mtn_momo",
        ZAR: "flutterwave",
        GHS: "flutterwave",
        EGP: "flutterwave",
        MAD: "flutterwave",
        TZS: "flutterwave",
        UGX: "flutterwave",
        XOF: "flutterwave",
      };
    })(),
  },

  // Stellar
  stellar: {
    network: env.STELLAR_NETWORK,
    horizonUrl: env.STELLAR_HORIZON_URL,
    treasuryAccountId: env.STELLAR_TREASURY_ACCOUNT_ID,
    /** Soroban RPC (simulate + send). Override if default host fails DNS (e.g. use SDF friendbot list / custom RPC). */
    sorobanRpcUrl: ((): string => {
      const explicit = env.STELLAR_SOROBAN_RPC_URL?.trim();
      if (explicit) return explicit;
      return env.STELLAR_NETWORK === "mainnet"
        ? "https://soroban-mainnet.stellar.org"
        : "https://soroban-testnet.stellar.org";
    })(),
    secretKey: env.STELLAR_SECRET_KEY,
    networkPassphrase:
      env.STELLAR_NETWORK === "mainnet"
        ? "Public Global Stellar Network ; September 2015"
        : "Test SDF Network ; September 2015",
    /** Network-native asset code shown to callers for wallet bootstrap (default XLM, or PI when bootstrap profile says so). */
    nativeAssetCode: ((): string => {
      const explicit = env.STELLAR_NATIVE_ASSET_CODE?.trim();
      if (explicit) return explicit.toUpperCase();
      const bootstrapProfile = (env.TESTNET_CUSTODIAL_BOOTSTRAP ?? "xlm").trim().toLowerCase();
      return bootstrapProfile.includes("pi") ? "PI" : "XLM";
    })(),
    /** Wallet activation strategy. Default keeps the current create-account path, but makes it explicit/configurable. */
    activationStrategy: env.WALLET_ACTIVATION_STRATEGY,
    /** Optional bootstrap profile from deployment docs/runbooks; used only for config alignment and diagnostics. */
    bootstrapProfile: env.TESTNET_CUSTODIAL_BOOTSTRAP,
    /** Minimum network-native balance sent to user wallet for activation. */
    activationAmount: ((): string => {
      const raw =
        env.WALLET_ACTIVATION_AMOUNT ||
        env.WALLET_ACTIVATION_NATIVE ||
        env.WALLET_ACTIVATION_XLM ||
        env.STELLAR_MIN_BALANCE ||
        "1";
      return raw.trim() || "1";
    })(),
    /** Backwards-compatible numeric alias for older callers/tests that still reference minBalanceXlm. */
    minBalanceXlm: (() => {
      const parsed = Number.parseFloat(
        env.WALLET_ACTIVATION_AMOUNT ||
          env.WALLET_ACTIVATION_NATIVE ||
          env.WALLET_ACTIVATION_XLM ||
          env.STELLAR_MIN_BALANCE ||
          "1",
      );
      return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
    })(),
    /** Base transaction fee in stroops used as fallback when dynamic fee fetch is disabled or fails. Default 100. */
    baseFeeStroops: env.STELLAR_BASE_FEE_STROOPS,
    /** When true, fetches the current recommended base fee from Horizon before each transaction. Falls back to baseFeeStroops on failure. */
    useDynamicFees: env.STELLAR_USE_DYNAMIC_FEES === "true",
    /** Maximum total fee per Soroban transaction in stroops (base + resource fees). Default 10M stroops (~50 XLM at base fee 100). */
    sorobanMaxFeeStroops: env.STELLAR_SOROBAN_MAX_FEE_STROOPS,
    /** Minimum total fee per Soroban transaction in stroops to prevent underpricing. Default 5000 stroops. */
    sorobanMinFeeStroops: env.STELLAR_SOROBAN_MIN_FEE_STROOPS,
    /** AB-052: buffer (bps) added on top of the live base fee for classic payments. */
    feeSurgeBufferBps: env.STELLAR_FEE_SURGE_BUFFER_BPS,
    /** AB-052: hard ceiling (stroops) for a single classic payment fee. */
    maxPaymentFeeStroops: env.STELLAR_MAX_PAYMENT_FEE_STROOPS,
    /** Circle USDC issuer on Stellar testnet, configured via the environment. */
    usdcIssuerTestnet: env.USDC_ISSUER_TESTNET,
    /** Circle USDC issuer on Stellar mainnet, configured via the environment. */
    usdcIssuerMainnet: env.USDC_ISSUER_MAINNET,
    /** Stellar asset code for the USDC-like swap asset on testnet (4–12 alphanumeric). Default `USDC`. */
    usdcAssetCodeTestnet: env.USDC_ASSET_CODE_TESTNET,
    /** Stellar asset code for the USDC-like swap asset on mainnet. Default `USDC`. */
    usdcAssetCodeMainnet: env.USDC_ASSET_CODE_MAINNET,
    /** Slippage tolerance for the USDC→XLM DEX swap in basis points. Default 50 = 0.5%. */
    usdcXlmSlippageBps: env.USDC_XLM_SLIPPAGE_BPS,
  },

  // Bulk Transfer (#441)
  bulkTransfer: {
    chunkSize: env.BULK_TRANSFER_CHUNK_SIZE,
    maxFileSizeBytes: env.BULK_TRANSFER_MAX_FILE_SIZE_BYTES,
  },

  // Smart Contracts
  contracts: {
    oracle: env.CONTRACT_ORACLE || "",
    reserveTracker: env.CONTRACT_RESERVE_TRACKER || "",
    minting: env.CONTRACT_MINTING || "",
    burning: env.CONTRACT_BURNING || "",
    savingsVault: env.CONTRACT_SAVINGS_VAULT || "",
    lendingPool: env.CONTRACT_LENDING_POOL || "",
    escrow: env.CONTRACT_ESCROW || "",
  },

  // Bulk transfer CSV upload processing is defined once, below, reading the
  // validated `env` rather than process.env directly.

  // Oracle (40/40/20: central bank, fintech, forex)
  oracle: {
    updateIntervalHours: env.ORACLE_UPDATE_INTERVAL_HOURS,
    emergencyThreshold: env.ORACLE_EMERGENCY_THRESHOLD,
    maxDeviationPerUpdate: env.ORACLE_MAX_DEVIATION_PER_UPDATE,
    circuitBreakerThreshold: env.ORACLE_CIRCUIT_BREAKER_THRESHOLD,
    forex: {
      baseUrl: env.EXCHANGERATE_API_BASE_URL,
      apiKey: env.EXCHANGERATE_API_KEY,
    },
    centralBankUrls: ((): Record<string, string> => {
      const raw = env.CURRENCY_CENTRAL_BANK_URLS;
      if (raw) {
        try {
          return JSON.parse(raw) as Record<string, string>;
        } catch {
          /* ignore */
        }
      }
      return {};
    })(),
  },

  // Reserve
  reserve: {
    minRatio: env.RESERVE_MIN_RATIO,
    targetRatio: env.RESERVE_TARGET_RATIO,
    alertThreshold: env.RESERVE_ALERT_THRESHOLD,
    // #627: Percentage drift threshold above which a currency is considered over/underweight
    // and triggers rebalancing instructions. Default 1 (1%). Set via RESERVE_DRIFT_THRESHOLD_PCT.
    driftThresholdPct: env.RESERVE_DRIFT_THRESHOLD_PCT,
  },

  // Notifications (email / SMS)
  notification: {
    emailProvider: env.NOTIFICATION_EMAIL_PROVIDER,
    emailFrom: env.NOTIFICATION_FROM_EMAIL,
    smtp: {
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_SECURE === "true",
      user: env.SMTP_USER,
      pass: env.SMTP_PASS,
      maxConnections: env.SMTP_MAX_CONNECTIONS,
      maxMessages: env.SMTP_MAX_MESSAGES,
    },
    sendgridApiKey: env.SENDGRID_API_KEY,
    sesRegion: env.AWS_REGION || env.AWS_SES_REGION || "us-east-1",
    sesAccessKeyId: env.AWS_ACCESS_KEY_ID,
    sesSecretAccessKey: env.AWS_SECRET_ACCESS_KEY,
    smsProvider: env.NOTIFICATION_SMS_PROVIDER,
    alertEmail: env.NOTIFICATION_ALERT_EMAIL,
    twilioAccountSid: env.TWILIO_ACCOUNT_SID,
    twilioAuthToken: env.TWILIO_AUTH_TOKEN,
    twilioFromNumber: env.TWILIO_FROM_NUMBER,
    africasTalkingApiKey: env.AFRICAS_TALKING_API_KEY,
    africasTalkingUsername: env.AFRICAS_TALKING_USERNAME,
  },

  // Outbound webhooks
  webhook: {
    url: env.WEBHOOK_URL,
    secret: env.WEBHOOK_SECRET,
    signatureBypass: webhookBypassEnabled,
    timestampToleranceMs: env.WEBHOOK_TIMESTAMP_TOLERANCE_MS,
  },

  // Limits are NOT exposed here on purpose. `config.limits` existed but had no
  // readers anywhere in the codebase, so a second copy of the retail/business/
  // government USD limits sat in config that nothing consumed: setting the
  // LIMIT_* variables appeared to configure limits while changing nothing. The
  // live implementation is `src/config/limits.ts`, which reads process.env
  // directly via `readNumber(name, fallback)` and is consumed by
  // `src/services/limits/limitsService.ts`. Keep the defaults in that one place.

  // Auth Security
  auth: {
    bruteMaxAttempts: env.AUTH_BRUTE_MAX_ATTEMPTS,
    bruteLockoutMs: env.AUTH_BRUTE_LOCKOUT_MS,
    captchaSecret: env.CAPTCHA_SECRET,
    captchaEnforcement: env.CAPTCHA_ENFORCEMENT,
  },

  mint: {
    confirmationSecret: env.MINT_CONFIRMATION_SECRET,
  },

  jurisdiction: {
    licensedJurisdictions: env.LICENSED_JURISDICTIONS.split(",")
      .map((code) => code.trim().toUpperCase())
      .filter(Boolean),
    enforce: env.JURISDICTION_ENFORCE === "true",
    kycOperatingModel: env.KYC_OPERATING_MODEL,
  },

  openai: {
    apiKey: env.OPENAI_API_KEY || "",
    orgMonthlyBudgetUsd: env.OPENAI_ORG_MONTHLY_BUDGET_USD,
    maxTokensPerRequest: env.OPENAI_MAX_TOKENS_PER_REQUEST,
    // AB-025: Fail-open behaviour (defaults to false / fail-closed for security & KYC compliance).
    // When false, downstream callers fail closed when OpenAI service is degraded.
    failOpenEnabled: env.OPENAI_FAIL_OPEN_ENABLED === "true",
    failOpenTimeoutMs: env.OPENAI_FAIL_OPEN_TIMEOUT_MS,
    failOpenMaxRetries: env.OPENAI_FAIL_OPEN_MAX_RETRIES,
    failOpenRetryBaseMs: env.OPENAI_FAIL_OPEN_RETRY_BASE_MS,
  },

  // PII encryption key for KYC and sensitive field encryption
  piiEncryptionKey: env.PII_ENCRYPTION_KEY,

  // Startup database connection retry (#402)
  database: {
    connectMaxRetries: env.DB_CONNECT_MAX_RETRIES,
    connectBaseBackoffMs: env.DB_CONNECT_BASE_BACKOFF_MS,
    connectMaxBackoffMs: env.DB_CONNECT_MAX_BACKOFF_MS,
  },

  // #381: WAL / continuous backup configuration
  walBackup: {
    configured: env.PG_WAL_BACKUP_CONFIGURED === "true",
    provider: env.PG_WAL_BACKUP_PROVIDER || "",
  },

  // #383: Migration table replication / promotion safety.
  prismaMigrationHistory: {
    replicated: env.PRISMA_MIGRATION_HISTORY_REPLICATED === "true",
  },

  // CORS — explicit origins only; wildcard * is rejected (incompatible with credentials)
  corsOrigin: parseCorsOrigins(env.CORS_ORIGIN, env.NODE_ENV),
  corsOrigins: parseCorsOrigins(env.CORS_ORIGIN, env.NODE_ENV),

  // CDN — when set, DNS prefetch is enabled so browsers can resolve the CDN domain early
  cdnUrl: env.CDN_URL ?? null,

  // #436: Memory leak detection configuration
  memory: {
    leakThresholdPct: env.MEMORY_LEAK_THRESHOLD_PCT,
    checkIntervalMs: env.MEMORY_CHECK_INTERVAL_MS,
    heapDumpDir: env.HEAP_DUMP_DIR,
  },
};
