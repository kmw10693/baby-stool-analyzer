import { pino, type Logger } from "pino";
import type { Config } from "./config.js";

/**
 * Privacy note: request/response bodies carry infant diaper photos and a
 * free-text caregiver note. We never log the body, and redact credential
 * headers plus any stray `image` / `data` fields as defence in depth.
 */
export function createLogger(config: Config): Logger {
  const usePretty =
    process.env.NODE_ENV !== "production" && process.env.NODE_ENV !== "test";

  return pino({
    level: process.env.NODE_ENV === "test" ? "silent" : config.LOG_LEVEL,
    redact: {
      paths: [
        "req.headers.authorization",
        "req.headers.cookie",
        "req.headers['x-api-key']",
        "image",
        "data",
        "*.image",
        "*.data",
      ],
      remove: true,
    },
    transport: usePretty
      ? {
          target: "pino-pretty",
          options: { translateTime: "HH:MM:ss", ignore: "pid,hostname" },
        }
      : undefined,
  });
}
