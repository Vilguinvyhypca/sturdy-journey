import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { rename, rm } from "node:fs/promises";
import sharp from "sharp";

export async function generatePhotoThumbnail(source) {
  const destination = `${source}.jpg`;
  const temporary = `${destination}.${randomUUID()}.tmp`;
  try {
    await sharp(source, { failOn: "warning", limitInputPixels: 64_000_000, pages: 1 })
      .rotate()
      .resize(640, 640, { fit: "cover", withoutEnlargement: true })
      .jpeg({ quality: 78, mozjpeg: true })
      .toFile(temporary);
    await rename(temporary, destination);
  } catch (error) {
    await rm(temporary, { force: true });
    throw error;
  }
}

export async function generateThumbnail(source) {
  const destination = `${source}.jpg`;
  const temporary = `${destination}.${randomUUID()}.jpg`;
  try {
    await new Promise((resolve, reject) => {
      const child = spawn("ffmpeg", ["-hide_banner", "-loglevel", "error", "-ss", "0.5", "-i", source, "-frames:v", "1", "-vf", "scale=640:-2", "-q:v", "4", "-y", temporary], { stdio: "ignore" });
      child.once("error", reject);
      child.once("close", (code) => code === 0 ? resolve() : reject(new Error(`FFmpeg exited with status ${code}`)));
    });
    await rename(temporary, destination);
  } catch (error) {
    await rm(temporary, { force: true });
    throw error;
  }
}

export async function generatePlayback(source) {
  const destination = `${source}.web.mp4`;
  const temporary = `${destination}.${randomUUID()}.tmp.mp4`;
  try {
    const codecArgs = [
      "-c:v", "libx264", "-preset", "veryfast", "-crf", "27",
      "-maxrate", "2M", "-bufsize", "4M",
      "-vf", "scale='min(1280,iw)':'min(720,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2",
      "-pix_fmt", "yuv420p",
      "-c:a", "aac", "-profile:a", "aac_low", "-ac", "2", "-b:a", "96k",
    ];
    await new Promise((resolve, reject) => {
      const child = spawn("ffmpeg", ["-hide_banner", "-loglevel", "error", "-i", source, "-map", "0:v:0", "-map", "0:a:0?", ...codecArgs, "-movflags", "+faststart", "-y", temporary], { stdio: "ignore" });
      child.once("error", reject);
      child.once("close", (code) => code === 0 ? resolve() : reject(new Error(`FFmpeg exited with status ${code}`)));
    });
    await rename(temporary, destination);
  } catch (error) {
    await rm(temporary, { force: true });
    throw error;
  }
  return `${source}.web.mp4`;
}
