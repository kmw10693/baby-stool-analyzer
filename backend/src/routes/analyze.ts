import type { FastifyInstance, FastifyPluginAsync } from "fastify";
import type { Config } from "../config.js";
import { AnalyzeRequestSchema } from "../domain/schema.js";
import type { AnalysisEngine } from "../engine/index.js";
import { decodeImage, sniffMime } from "../image/decode.js";
import { runAnalysis } from "../pipeline.js";
import { HttpError } from "../util/errors.js";

export function analyzeRoutes(
  engine: AnalysisEngine,
  config: Config,
): FastifyPluginAsync {
  return async (app: FastifyInstance) => {
    app.post("/v1/analyze", async (request, reply) => {
      const parsed = AnalyzeRequestSchema.safeParse(request.body);
      if (!parsed.success) {
        throw new HttpError(
          400,
          "invalid_request",
          "요청 형식이 올바르지 않습니다.",
          parsed.error.flatten(),
        );
      }

      const { image, context } = parsed.data;
      const { buffer } = decodeImage(image);
      if (buffer.length === 0) {
        throw new HttpError(400, "invalid_image", "이미지를 디코딩할 수 없습니다.");
      }
      if (buffer.length > config.MAX_IMAGE_BYTES) {
        throw new HttpError(
          413,
          "image_too_large",
          `이미지가 너무 큽니다. 최대 ${config.MAX_IMAGE_BYTES} 바이트까지 허용됩니다.`,
        );
      }
      if (!sniffMime(buffer)) {
        throw new HttpError(
          400,
          "unsupported_image",
          "지원하지 않는 이미지 형식입니다. JPEG, PNG, WebP만 지원합니다.",
        );
      }

      const start = Date.now();
      const result = await runAnalysis({
        imageBuffer: buffer,
        context,
        engine,
        config,
      });

      request.log.info(
        {
          reqId: request.id,
          severity: result.severity,
          needsRetake: result.needsRetake,
          rules: result.triggeredRules.map((r) => r.id),
          imageQuality: result.assessment.imageQuality,
          engine: result.engine.name,
          processingMs: Date.now() - start,
        },
        "analysis complete",
      );

      return reply.send({
        ...result,
        requestId: request.id,
        processingMs: Date.now() - start,
      });
    });
  };
}
