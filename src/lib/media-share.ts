import type { MediaItem } from "./media";
import type { Profile } from "./profile-types";

export function mediaSharePath(item: MediaItem, profile: Pick<Profile, "slug"> | null) {
  if (profile && item.id.startsWith("local:")) {
    const publicId = item.id.slice("local:".length);
    const kind = item.type === "video" ? "watch" : "view";
    return `/${kind}/${encodeURIComponent(profile.slug)}/${encodeURIComponent(publicId)}`;
  }

  return `/${item.type === "video" ? "videos" : "photos"}/${encodeURIComponent(item.id)}`;
}

export function matchesShareProfile(profile: Profile | null, shareProfile: string | string[] | undefined) {
  return shareProfile === undefined || (typeof shareProfile === "string" && profile?.slug === shareProfile);
}
