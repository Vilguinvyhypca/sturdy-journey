import "server-only";
import { randomInt } from "node:crypto";
import type { MediaItem } from "@/lib/media";
import { mediaProfileId, type Profile } from "@/lib/profile-types";
import { readProfiles } from "@/lib/profiles";

export async function getRandomProfile(excludeProfileId?: string, profileCatalog?: Profile[]): Promise<Profile | null> {
  const candidates = (profileCatalog ?? await readProfiles()).filter((profile) => profile.id !== excludeProfileId);
  if (candidates.length === 0) return null;
  return candidates[randomInt(candidates.length)];
}

export function getPublicProfileAvatarUrl(profile: Profile, media: MediaItem[]) {
  return media.find((item) => item.id === profile.avatarMediaId
    && item.type === "photo"
    && item.visibility === "public"
    && mediaProfileId(item) === profile.id
    && item.id.startsWith("local:"))?.url;
}
