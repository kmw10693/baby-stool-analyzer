import type { Config } from "../config.js";
import type { Assessment, AnalyzeContext } from "../domain/schema.js";
import { MockEngine } from "./mock.js";

export interface EngineInput {
  imageBase64: string;
  mediaType: "image/jpeg";
  context: AnalyzeContext;
}

export interface AnalysisEngine {
  readonly name: string;
  readonly model?: string;
  analyze(input: EngineInput): Promise<Assessment>;
}

export async function createEngine(config: Config): Promise<AnalysisEngine> {
  if (config.engine === "mock") return new MockEngine();
  // Loaded lazily so the mock/test path never imports the Anthropic SDK.
  const { ClaudeEngine } = await import("./claude.js");
  return ClaudeEngine.fromConfig(config);
}
