import { NextResponse } from "next/server";
import { getLocalMediaStorage, readMedia } from "@/lib/db";
import { mediaProfileId } from "@/lib/profile-types";
import { localSocialPhotoPreviewResponse, usesLocalStorage } from "@/lib/local-storage";
import { usesDatabase } from "@/lib/database";
import { recordFailure } from "@/lib/operation-log.cjs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const previewProfileId = process.env.SOCIAL_PREVIEW_PROFILE_ID ?? "minamigessel";

function missing() {
  return new Response("Not found", {
    status: 404,
    headers: { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" },
  });
}

export async function GET(request: Request) {
  if (usesDatabase || !usesLocalStorage) return missing();
  const id = new URL(request.url).searchParams.get("id");
  if (!id || id.length > 2048) return missing();

  const media = (await readMedia()).find((item) => item.id === id);
  if (!media || media.type !== "photo" || media.visibility !== "public" || mediaProfileId(media) !== previewProfileId) return missing();

  const storage = await getLocalMediaStorage(id);
  if (storage?.provider !== "local" || storage.access !== "private") return missing();

  try {
    return await localSocialPhotoPreviewResponse(storage.objectKey);
  } catch (error) {
    if (["ENOENT", "ELOOP"].includes((error as NodeJS.ErrnoException).code ?? "")) return missing();
    await recordFailure("media.thumbnail", error);
    return new Response("Preview temporarily unavailable", {
      status: 503,
      headers: { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" },
    });
  }
}
