import Anthropic from "@anthropic-ai/sdk";
import type { Config } from "../config.js";
import { AssessmentSchema } from "../domain/schema.js";
import {
  AMOUNTS,
  CONSISTENCIES,
  FINDINGS,
  IMAGE_QUALITIES,
  PHOTO_ISSUES,
  STOOL_COLORS,
} from "../domain/types.js";
import { EngineError } from "../util/errors.js";
import type { AnalysisEngine, EngineInput } from "./index.js";
import { SYSTEM_PROMPT, buildUserPrompt } from "./prompt.js";

const TOOL_NAME = "record_stool_assessment";

/**
 * Structured output is obtained via a single forced-ish tool call and then
 * re-validated with `AssessmentSchema`.
 *
 * NOTE: when @anthropic-ai/sdk is upgraded to a version with
 * `client.messages.parse()` + `output_config` (format + effort), this can be
 * simplified to a `zodOutputFormat(AssessmentSchema)` call and the hand-written
 * JSON Schema below deleted. `Config.ANALYSIS_EFFORT` is reserved for that.
 */
const ASSESSMENT_TOOL: Anthropic.Tool = {
  name: TOOL_NAME,
  description:
    "Record the objective, visible state of the infant stool in the photo. Description only — no advice, diagnosis, or reassurance.",
  input_schema: {
    type: "object",
    additionalProperties: false,
    required: [
      "stoolPresent",
      "imageQuality",
      "imageQualityNotes",
      "photoIssues",
      "color",
      "colorDescription",
      "consistency",
      "consistencyDescription",
      "findings",
      "approxAmount",
      "objectiveDescription",
      "modelConfidence",
      "uncertaintyNotes",
    ],
    properties: {
      stoolPresent: {
        type: "boolean",
        description: "Whether any stool is actually visible in the photo.",
      },
      imageQuality: {
        type: "string",
        enum: [...IMAGE_QUALITIES],
        description:
          "Usability of the photo. 'poor' if dim, blurry, strongly colour-tinted, over-exposed, or the stool is mostly hidden.",
      },
      imageQualityNotes: {
        type: "string",
        description:
          "Short note on any lighting/focus/framing/colour-cast problem. Empty string if none.",
      },
      photoIssues: {
        type: "array",
        items: { type: "string", enum: [...PHOTO_ISSUES] },
        description:
          "Every photo problem that makes the stool hard to judge: too_dark, blurry (motion or focus), too_far (diaper small in frame), overexposed, color_cast (tinted light), partly_hidden. Empty array if none.",
      },
      color: {
        type: "string",
        enum: [...STOOL_COLORS],
        description:
          "Single closest primary colour. Never round black, bright_red, dark_red, white_or_pale, or gray to a neighbouring colour.",
      },
      colorDescription: {
        type: "string",
        description: "Free-text description of the colour(s), including range and variation.",
      },
      consistency: { type: "string", enum: [...CONSISTENCIES] },
      consistencyDescription: { type: "string" },
      findings: {
        type: "array",
        items: { type: "string", enum: [...FINDINGS] },
        description:
          'All notable findings. Use ["none"] if there are none. "black_tarry_appearance" only when black AND sticky/tar-like. "visible_red_blood" for red streaks, flecks, spots, or red jelly-like material.',
      },
      approxAmount: { type: "string", enum: [...AMOUNTS] },
      objectiveDescription: {
        type: "string",
        description:
          "1-3 sentences describing only what is visibly present. No advice, no diagnosis, no reassurance.",
      },
      modelConfidence: {
        type: "number",
        minimum: 0,
        maximum: 1,
        description: "Overall confidence in this assessment, 0 to 1.",
      },
      uncertaintyNotes: {
        type: "string",
        description: "What you are unsure about and why. Empty string if fully confident.",
      },
    },
  },
};

export class ClaudeEngine implements AnalysisEngine {
  readonly name = "claude";

  constructor(
    private readonly client: Anthropic,
    readonly model: string,
    private readonly maxTokens: number,
  ) {}

  static fromConfig(config: Config): ClaudeEngine {
    // Anthropic() resolves ANTHROPIC_API_KEY / ANTHROPIC_AUTH_TOKEN / an
    // `ant auth login` profile from the environment.
    return new ClaudeEngine(
      new Anthropic(),
      config.ANALYSIS_MODEL,
      config.ANALYSIS_MAX_TOKENS,
    );
  }

  async analyze(input: EngineInput) {
    try {
      const res = await this.client.messages.create({
        model: this.model,
        max_tokens: this.maxTokens,
        system: SYSTEM_PROMPT,
        tools: [ASSESSMENT_TOOL],
        tool_choice: { type: "auto" },
        messages: [
          {
            role: "user",
            content: [
              {
                type: "image",
                source: {
                  type: "base64",
                  media_type: input.mediaType,
                  data: input.imageBase64,
                },
              },
              {
                type: "text",
                text: `${buildUserPrompt(input.context)}\n\nCall the ${TOOL_NAME} tool exactly once with your assessment. Do not reply with anything else.`,
              },
            ],
          },
        ],
      });

      if ((res.stop_reason as string) === "refusal") {
        throw new EngineError("model declined the request");
      }

      const toolUse = res.content.find(
        (b): b is Anthropic.ToolUseBlock =>
          b.type === "tool_use" && b.name === TOOL_NAME,
      );
      if (!toolUse) {
        throw new EngineError("model did not return a structured assessment");
      }

      const parsed = AssessmentSchema.safeParse(toolUse.input);
      if (!parsed.success) {
        throw new EngineError(
          `model output failed validation: ${parsed.error.message}`,
        );
      }
      return parsed.data;
    } catch (err) {
      if (err instanceof EngineError) throw err;
      if (err instanceof Anthropic.APIError) {
        throw new EngineError(`Anthropic API error (status ${err.status})`, err);
      }
      throw new EngineError("unexpected analysis failure", err);
    }
  }
}
