import { z } from "zod";

const EnvSchema = z.object({
  PORT: z.coerce.number().int().positive().default(8080),
  HOST: z.string().default("0.0.0.0"),
  ENGINE: z.enum(["claude", "mock"]).optional(),
  ANALYSIS_MODEL: z.string().min(1).default("claude-opus-5"),
  ANALYSIS_EFFORT: z
    .enum(["low", "medium", "high", "xhigh", "max"])
    .default("medium"),
  ANALYSIS_MAX_TOKENS: z.coerce.number().int().positive().default(8000),
  WHITE_BALANCE: z.enum(["on", "off"]).default("off"),
  MAX_IMAGE_DIMENSION: z.coerce.number().int().positive().default(1024),
  MAX_IMAGE_BYTES: z.coerce.number().int().positive().default(6_000_000),
  BODY_LIMIT_BYTES: z.coerce.number().int().positive().default(12_000_000),
  CONFIDENCE_THRESHOLD: z.coerce.number().min(0).max(1).default(0.45),
  RATE_LIMIT_MAX: z.coerce.number().int().positive().default(30),
  RATE_LIMIT_WINDOW: z.string().default("1 minute"),
  CORS_ORIGIN: z.string().default("*"),
  LOG_LEVEL: z
    .enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"])
    .default("info"),
});

export type EngineName = "claude" | "mock";

export interface Config extends z.infer<typeof EnvSchema> {
  /** Resolved engine: explicit ENGINE, else "claude" iff a credential is present. */
  engine: EngineName;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = EnvSchema.parse(env);
  const hasCredential = Boolean(
    env.ANTHROPIC_API_KEY || env.ANTHROPIC_AUTH_TOKEN,
  );
  const engine: EngineName = parsed.ENGINE ?? (hasCredential ? "claude" : "mock");
  return { ...parsed, engine };
}
