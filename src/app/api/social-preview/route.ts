import { randomInt } from "node:crypto";
import { NextResponse } from "next/server";
import { getProfile, readProfiles } from "@/lib/profiles";
import { readMedia } from "@/lib/db";
import { mediaProfileId } from "@/lib/profile-types";
import { usesLocalStorage } from "@/lib/local-storage";
import { usesDatabase } from "@/lib/database";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const previewProfileId = process.env.SOCIAL_PREVIEW_PROFILE_ID ?? "minamigessel";
const maximumPreviewCandidates = 32;
const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };

export async function GET() {
  if (usesDatabase || !usesLocalStorage) {
    return NextResponse.json({ error: "Social previews require the local profile catalog and media storage." }, { status: 503, headers });
  }

  const profile = (await readProfiles()).find((item) => item.id === previewProfileId);
  if (!profile) return NextResponse.json({ error: "Social preview profile is unavailable." }, { status: 503, headers });

  const eligible = (await readMedia()).filter((item) =>
    item.type === "photo" && item.visibility === "public" && mediaProfileId(item) === previewProfileId && !item.processing,
  );
  if (!eligible.length) return NextResponse.json({ error: "No public photos are available for social previews." }, { status: 404, headers });

  // Send a bounded random sample. The Worker briefly caches this manifest,
  // then chooses a fresh candidate for each visitor.
  for (let index = eligible.length - 1; index > 0; index -= 1) {
    const swapIndex = randomInt(index + 1);
    [eligible[index], eligible[swapIndex]] = [eligible[swapIndex], eligible[index]];
  }

  return NextResponse.json({
    items: eligible.slice(0, maximumPreviewCandidates).map((item) => ({
      id: item.id,
      imagePath: `/api/social-preview-image?id=${encodeURIComponent(item.id)}`,
    })),
  }, { headers });
}
