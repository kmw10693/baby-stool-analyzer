import { afterAll, beforeAll } from "vitest";
import { loadConfig } from "../src/config.js";
import { MockEngine } from "../src/engine/mock.js";
import { buildServer } from "../src/server.js";
import { PNG_1X1_DATA_URL } from "./fixtures.js";

let app: Awaited<ReturnType<typeof buildServer>>;

beforeAll(async () => {
  app = await buildServer({
    config: loadConfig({
      ...process.env,
      ENGINE: "mock",
      RATE_LIMIT_MAX: "1000",
      LOG_LEVEL: "silent",
    }),
    engine: new MockEngine(),
  });
});

afterAll(async () => {
  await app.close();
});

describe("GET /healthz", () => {
  it("reports the active engine", async () => {
    const res = await app.inject({ method: "GET", url: "/healthz" });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ status: "ok", engine: "mock" });
  });
});

describe("POST /v1/analyze", () => {
  it("returns a full analysis for a valid request", async () => {
    const res = await app.inject({
      method: "POST",
      url: "/v1/analyze",
      payload: { image: PNG_1X1_DATA_URL, context: { locale: "ko" } },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.severity).toBe("info");
    expect(body.requestId).toBeTruthy();
    expect(typeof body.spokenSummary).toBe("string");
  });

  it("routes a 'blood' caregiver note to call_doctor", async () => {
    const res = await app.inject({
      method: "POST",
      url: "/v1/analyze",
      payload: {
        image: PNG_1X1_DATA_URL,
        context: { locale: "ko", note: "피가 섞여 있어요" },
      },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().severity).toBe("call_doctor");
  });

  it("rejects a request with no image (400)", async () => {
    const res = await app.inject({
      method: "POST",
      url: "/v1/analyze",
      payload: {},
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error).toBe("invalid_request");
  });

  it("rejects a non-image payload (400)", async () => {
    const res = await app.inject({
      method: "POST",
      url: "/v1/analyze",
      payload: { image: Buffer.from("not an image").toString("base64") },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error).toBe("unsupported_image");
  });
});
