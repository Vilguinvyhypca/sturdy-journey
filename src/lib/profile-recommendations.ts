import "server-only";
import { randomInt } from "node:crypto";
import type { MediaItem } from "@/lib/media";
import { mediaProfileId, type Profile } from "@/lib/profile-types";
import { readProfiles } from "@/lib/profiles";

export async function getRandomProfile(excludeProfileId?: string): Promise<Profile | null> {
  const profiles = (await readProfiles()).filter((profile) => profile.id !== excludeProfileId);
  if (profiles.length === 0) return null;
  return profiles[randomInt(profiles.length)];
}

export function getPublicProfileAvatarUrl(profile: Profile, media: MediaItem[]) {
  return media.find((item) => item.id === profile.avatarMediaId
    && item.type === "photo"
    && item.visibility === "public"
    && mediaProfileId(item) === profile.id
    && item.id.startsWith("local:"))?.url;
}
