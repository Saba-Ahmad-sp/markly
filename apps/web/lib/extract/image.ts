import "server-only";
import sharp from "sharp";
import { safeFetch } from "./safe-fetch";

export interface ProcessedImage {
  buffer: Buffer;
  width: number;
  height: number;
  dominantColor: string;
}

const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const OUTPUT_WIDTH = 800;

export async function downloadImage(url: string): Promise<Buffer> {
  const res = await safeFetch(url, {
    maxBytes: MAX_IMAGE_BYTES,
    accept: "image/avif,image/webp,image/png,image/jpeg,image/*;q=0.8",
    allowTypes: ["image/"],
  });
  return res.body;
}

export async function imageSize(buffer: Buffer): Promise<{ width: number; height: number }> {
  const meta = await sharp(buffer, { limitInputPixels: 40_000_000 }).metadata();
  return { width: meta.width ?? 0, height: meta.height ?? 0 };
}

function toHex(c: { r: number; g: number; b: number }): string {
  return `#${[c.r, c.g, c.b].map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;
}

/**
 * Normalizes any thumbnail to an 800px-wide WebP and reads its dominant colour.
 * `cropTo` crops the centre to an aspect ratio first (used for letterboxed Shorts covers).
 */
export async function processImage(
  input: Buffer,
  opts: { cropTo?: { w: number; h: number } } = {},
): Promise<ProcessedImage> {
  let source = input;
  if (opts.cropTo) {
    // Letterboxed covers (YouTube hqdefault) have black bars: trim them before cropping.
    try {
      source = await sharp(input, { limitInputPixels: 40_000_000 })
        .trim({ background: "#000000", threshold: 24 })
        .toBuffer();
    } catch {
      source = input; // nothing to trim
    }
  }
  let pipeline = sharp(source, { limitInputPixels: 40_000_000 }).rotate();
  const meta = await pipeline.metadata();
  const srcW = meta.width ?? 0;
  const srcH = meta.height ?? 0;
  if (!srcW || !srcH) throw new Error("Image has no dimensions");

  if (opts.cropTo) {
    const target = opts.cropTo.w / opts.cropTo.h;
    let cw = srcW;
    let ch = srcH;
    if (srcW / srcH > target) cw = Math.round(srcH * target);
    else ch = Math.round(srcW / target);
    pipeline = pipeline.extract({
      left: Math.floor((srcW - cw) / 2),
      top: Math.floor((srcH - ch) / 2),
      width: cw,
      height: ch,
    });
  }

  const { data, info } = await pipeline
    .resize({ width: OUTPUT_WIDTH, withoutEnlargement: true })
    .webp({ quality: 78 })
    .toBuffer({ resolveWithObject: true });
  const stats = await sharp(data).stats();
  return {
    buffer: data,
    width: info.width,
    height: info.height,
    dominantColor: toHex(stats.dominant),
  };
}
