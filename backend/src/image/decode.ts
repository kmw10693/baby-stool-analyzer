export type SupportedMime = "image/jpeg" | "image/png" | "image/webp";

const DATA_URL_RE = /^data:(image\/(?:png|jpe?g|webp));base64,(.*)$/i;

export function decodeImage(payload: string): {
  buffer: Buffer;
  declaredMime?: string;
} {
  const trimmed = payload.trim();
  const m = DATA_URL_RE.exec(trimmed);
  const b64 = m ? m[2]! : trimmed;
  return {
    buffer: Buffer.from(b64, "base64"),
    declaredMime: m?.[1]?.toLowerCase(),
  };
}

/** Identify the container from magic bytes. Returns null for anything else. */
export function sniffMime(buf: Buffer): SupportedMime | null {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return "image/jpeg";
  }
  if (
    buf.length >= 8 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return "image/png";
  }
  if (
    buf.length >= 12 &&
    buf.toString("ascii", 0, 4) === "RIFF" &&
    buf.toString("ascii", 8, 12) === "WEBP"
  ) {
    return "image/webp";
  }
  return null;
}
