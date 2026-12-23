import { NextResponse } from "next/server";
import { getMediaById, getMuxVideo, usesDatabase } from "@/lib/database";
import { readMedia } from "@/lib/db";
import { usesBlobStorage, listBlobMedia } from "@/lib/storage";
import { getProfile } from "@/lib/profiles";
import type { MediaItem } from "@/lib/media";
import { mediaProfileId } from "@/lib/profile-types";
import { mediaSharePath } from "@/lib/media-share";

export async function GET(request: Request) {
  const id = new URL(request.url).searchParams.get("id")?.trim() ?? "";
  if (!id || id.length > 2_048) return NextResponse.json({ error: "Invalid media item." }, { status: 400, headers: { "Cache-Control": "no-store" } });

  let item: MediaItem | null = null;
  if (usesDatabase) {
    item = await getMediaById(id).catch(() => null) ?? await getMuxVideo(id, true).catch(() => null);
  } else {
    const saved = await readMedia();
    item = saved.find((media) => media.id === id) ?? null;
    if (!item && usesBlobStorage) item = (await listBlobMedia()).find((media) => media.id === id) ?? null;
  }
  if (!item) return NextResponse.json({ error: "Media item not found." }, { status: 404, headers: { "Cache-Control": "no-store" } });

  const profile = await getProfile(mediaProfileId(item));
  if (!profile) return NextResponse.json({ error: "Media profile not found." }, { status: 404, headers: { "Cache-Control": "no-store" } });
  return NextResponse.json({ href: mediaSharePath(item, profile) }, { headers: { "Cache-Control": "no-store" } });
}
