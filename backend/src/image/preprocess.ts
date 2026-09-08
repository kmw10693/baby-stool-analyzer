import sharp from "sharp";

export interface PreprocessOptions {
  maxDimension: number;
  whiteBalance: boolean;
}

export interface PreprocessResult {
  base64: string;
  mediaType: "image/jpeg";
  width: number;
  height: number;
  sourceBytes: number;
  outputBytes: number;
  whiteBalanceApplied: boolean;
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, n));
}

/**
 * Normalise an uploaded photo before analysis:
 *  - auto-orient from EXIF, then drop all metadata (sharp does this by default)
 *  - downscale so the longest side <= maxDimension
 *  - convert to sRGB
 *  - optional grey-world white balance (off by default — see .env.example)
 *  - re-encode as JPEG
 */
export async function preprocessImage(
  input: Buffer,
  opts: PreprocessOptions,
): Promise<PreprocessResult> {
  let normalized = await sharp(input, { failOnError: false })
    .rotate()
    .resize(opts.maxDimension, opts.maxDimension, {
      fit: "inside",
      withoutEnlargement: true,
    })
    .toColourspace("srgb")
    .toBuffer();

  let whiteBalanceApplied = false;
  if (opts.whiteBalance) {
    const stats = await sharp(normalized).stats();
    const [r, g, b] = stats.channels;
    if (r && g && b) {
      const means = [r.mean, g.mean, b.mean];
      const target = (means[0]! + means[1]! + means[2]!) / 3;
      const mul = means.map((mean) =>
        clamp(target / (mean || target), 0.6, 1.8),
      ) as [number, number, number];
      normalized = await sharp(normalized)
        .linear(mul, [0, 0, 0])
        .toBuffer();
      whiteBalanceApplied = true;
    }
  }

  const out = await sharp(normalized).jpeg({ quality: 85 }).toBuffer();
  const meta = await sharp(out).metadata();

  return {
    base64: out.toString("base64"),
    mediaType: "image/jpeg",
    width: meta.width ?? 0,
    height: meta.height ?? 0,
    sourceBytes: input.length,
    outputBytes: out.length,
    whiteBalanceApplied,
  };
}
