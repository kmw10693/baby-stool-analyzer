
const B = new URL("../src", import.meta.url).pathname;
const sharp = (await import("sharp")).default;
const { loadConfig } = await import(`${B}/config.ts`);
const { normalizeAssessment } = await import(`${B}/domain/schema.ts`);
const T = await import(`${B}/domain/types.ts`);
const { evaluate } = await import(`${B}/safety/rules.ts`);
const { buildOutcome } = await import(`${B}/safety/summary.ts`);
const { preprocessImage } = await import(`${B}/image/preprocess.ts`);
const { buildServer } = await import(`${B}/server.ts`);

const rank = (s: string) => T.SEVERITIES.indexOf(s);
const config = loadConfig({ ENGINE: "mock", LOG_LEVEL: "silent", RATE_LIMIT_MAX: "1000000" } as any);

// ---------- A. exhaustive rule sweep ----------
const realFindings = T.FINDINGS.filter((f: string) => f !== "none");
const subsets: string[][] = [];
for (let m = 0; m < 1 << realFindings.length; m++) subsets.push(realFindings.filter((_: any, i: number) => m & (1 << i)));
const ages = [undefined, 1, 3, 4, 30, 180];
const qual = [{ q: "good", c: 0.9 }, { q: "poor", c: 0.9 }, { q: "good", c: 0.3 }];
let n = 0, danger = 0, dangerHit = 0, forbidden = 0, noDisclaimer = 0, retakeDangerKept = 0, retakeDanger = 0, sweepMs = 0;
const bySev: Record<string, number> = {};
const t0 = performance.now();
for (const color of T.STOOL_COLORS) for (const consistency of T.CONSISTENCIES) for (const fs of subsets)
for (const approxAmount of T.AMOUNTS) for (const age of ages) for (const { q, c } of qual) {
  const a = normalizeAssessment({ stoolPresent: true, imageQuality: q, imageQualityNotes: "", photoIssues: q === "poor" ? ["too_dark"] : [],
    color, colorDescription: "", consistency, consistencyDescription: "", findings: fs.length ? fs : ["none"], approxAmount,
    objectiveDescription: "", modelConfidence: c, uncertaintyNotes: "" });
  const ctx: any = { locale: "ko", ...(age === undefined ? {} : { babyAgeDays: age }) };
  const ev = evaluate(a, ctx, config);
  const out = buildOutcome({ assessment: a, evaluation: ev });
  n++; bySev[out.severity] = (bySev[out.severity] ?? 0) + 1;
  const newborn = age !== undefined && age <= 3;
  const isDanger = color === "white_or_pale" || color === "gray" || color === "bright_red" || color === "dark_red"
    || fs.includes("visible_red_blood") || (fs.includes("black_tarry_appearance") && !newborn);
  if (isDanger) { danger++; if (rank(out.severity) >= rank("call_doctor")) dangerHit++;
    if (ev.needsRetake) { retakeDanger++; if (rank(out.severity) >= rank("call_doctor")) retakeDangerKept++; } }
  if (/정상|건강합|괜찮/.test(out.spokenSummary + out.detailedSummary)) forbidden++;
  if (!out.spokenSummary.includes("진단이 아닙니다")) noDisclaimer++;
}
sweepMs = performance.now() - t0;
console.log(JSON.stringify({ sweep: { n, danger, dangerHit, retakeDanger, retakeDangerKept, forbidden, noDisclaimer, bySev, usPerCase: (sweepMs * 1000 / n).toFixed(1) } }));

// ---------- B. preprocessing latency ----------
async function photo(w: number, h: number) {
  return sharp({ create: { width: w, height: h, channels: 3, background: { r: 200, g: 170, b: 60 }, noise: { type: "gaussian", mean: 140, sigma: 12 } } })
    .blur(1.2).jpeg({ quality: 88 }).toBuffer();
}
const pct = (xs: number[], p: number) => { const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.ceil(p / 100 * s.length) - 1)]; };
const pre: any = {};
const sizes: [string, number, number][] = [["12MP 4032x3024", 4032, 3024], ["3MP 2016x1512", 2016, 1512], ["1MP 1280x960", 1280, 960]];
const imgs: Record<string, Buffer> = {};
for (const [label, w, h] of sizes) {
  const buf = await photo(w, h); imgs[label] = buf;
  for (const wb of [false, true]) {
    const xs: number[] = []; let outB = 0;
    for (let i = 0; i < 33; i++) { const s = performance.now(); const r = await preprocessImage(buf, { maxDimension: 1024, whiteBalance: wb }); const d = performance.now() - s; if (i >= 3) xs.push(d); outB = r.outputBytes; }
    pre[`${label} wb=${wb ? "on" : "off"}`] = { inKB: Math.round(buf.length / 1024), outKB: Math.round(outB / 1024), p50: +pct(xs, 50).toFixed(1), p95: +pct(xs, 95).toFixed(1) };
  }
}
console.log(JSON.stringify({ preprocess: pre }));

// ---------- C. HTTP load test, mock engine ----------
const app = await buildServer({ config });
await app.listen({ port: 0, host: "127.0.0.1" });
const port = (app.server.address() as any).port;
const body = JSON.stringify({ image: `data:image/jpeg;base64,${imgs["3MP 2016x1512"].toString("base64")}`, context: { locale: "ko", babyAgeDays: 60, note: "흰색" } });
const load: any = {};
for (const conc of [1, 4, 16, 32]) {
  const total = conc === 1 ? 60 : 240; let next = 0, errors = 0; const lat: number[] = [];
  const s0 = performance.now();
  await Promise.all(Array.from({ length: conc }, async () => {
    while (next < total) { next++; const s = performance.now();
      const r = await fetch(`http://127.0.0.1:${port}/v1/analyze`, { method: "POST", headers: { "content-type": "application/json" }, body });
      const j: any = await r.json(); if (r.status !== 200 || j.severity !== "call_doctor") errors++; lat.push(performance.now() - s); }
  }));
  const wall = (performance.now() - s0) / 1000;
  load[`c${conc}`] = { requests: lat.length, errors, rps: +(lat.length / wall).toFixed(1), p50: +pct(lat, 50).toFixed(1), p95: +pct(lat, 95).toFixed(1), p99: +pct(lat, 99).toFixed(1) };
}
console.log(JSON.stringify({ load, bodyKB: Math.round(body.length / 1024) }));
// rate limit check with default config
const app2 = await buildServer({ config: loadConfig({ ENGINE: "mock", LOG_LEVEL: "silent" } as any) });
const codes: Record<number, number> = {};
for (let i = 0; i < 35; i++) { const r = await app2.inject({ method: "GET", url: "/healthz" }); codes[r.statusCode] = (codes[r.statusCode] ?? 0) + 1; }
console.log(JSON.stringify({ rateLimit35: codes }));
await app.close(); await app2.close();
