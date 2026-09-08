import { randomUUID } from "node:crypto";
import cors from "@fastify/cors";
import rateLimit from "@fastify/rate-limit";
import Fastify from "fastify";
import { loadConfig, type Config } from "./config.js";
import { createEngine, type AnalysisEngine } from "./engine/index.js";
import { createLogger } from "./logger.js";
import { analyzeRoutes } from "./routes/analyze.js";
import { EngineError, HttpError } from "./util/errors.js";

export interface BuildServerOptions {
  config?: Config;
  /** Inject an engine (tests). Otherwise chosen from config. */
  engine?: AnalysisEngine;
}

export async function buildServer(opts: BuildServerOptions = {}) {
  const config = opts.config ?? loadConfig();

  const app = Fastify({
    loggerInstance: createLogger(config),
    genReqId: () => randomUUID(),
    bodyLimit: config.BODY_LIMIT_BYTES,
  });

  await app.register(cors, {
    origin: config.CORS_ORIGIN === "*" ? true : config.CORS_ORIGIN.split(","),
  });
  await app.register(rateLimit, {
    max: config.RATE_LIMIT_MAX,
    timeWindow: config.RATE_LIMIT_WINDOW,
  });

  const engine = opts.engine ?? (await createEngine(config));

  // Registered before the routes so it is inherited by their plugin context.
  app.setErrorHandler((err, request, reply) => {
    if (err instanceof HttpError) {
      return reply.status(err.statusCode).send({
        error: err.code,
        message: err.message,
        details: err.details ?? undefined,
        requestId: request.id,
      });
    }
    if ((err as { statusCode?: number }).statusCode === 429) {
      return reply.status(429).send({
        error: "rate_limited",
        message: "요청이 너무 많습니다. 잠시 후 다시 시도하세요.",
        requestId: request.id,
      });
    }
    if (err instanceof EngineError) {
      request.log.error({ err }, "engine failure");
      return reply.status(502).send({
        error: "analysis_failed",
        message: "분석에 실패했습니다. 잠시 후 다시 시도하세요.",
        requestId: request.id,
      });
    }
    if ((err as { validation?: unknown }).validation) {
      return reply.status(400).send({
        error: "invalid_request",
        message: "요청 형식이 올바르지 않습니다.",
        requestId: request.id,
      });
    }
    request.log.error({ err }, "unhandled error");
    return reply.status(500).send({
      error: "internal_error",
      message: "서버 오류가 발생했습니다.",
      requestId: request.id,
    });
  });

  app.get("/healthz", async () => ({
    status: "ok",
    engine: engine.name,
    model: engine.model ?? null,
  }));

  await app.register(analyzeRoutes(engine, config));

  return app;
}
