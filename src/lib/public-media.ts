import { defaultProfileId, mediaProfileId } from "./profile-types";
import { usesLocalStorage } from "@/lib/local-storage";
import "server-only";

import { readMedia } from "@/lib/db";
import { listDatabaseMediaPage, usesDatabase, type MediaPage } from "@/lib/database";
import { paginateMedia } from "@/lib/media-page";
import { createMuxPlaybackTokens } from "@/lib/mux";
import {
  demoMedia,
  galleryPageSize,
  isSignedMuxUrl,
  muxPlaybackIdFromUrl,
  privatePhotoDeliveryUrl,
  type MediaItem,
} from "@/lib/media";
import { isPrivateBlobUrl } from "@/lib/storage";

function withPublicDelivery(item: MediaItem): MediaItem {
  const publicItem = { ...item };
  delete publicItem.originalFileName;
  if (isSignedMuxUrl(item.url)) {
    const playbackId = muxPlaybackIdFromUrl(item.url);
    return playbackId ? { ...publicItem, muxTokens: createMuxPlaybackTokens(playbackId) } : publicItem;
  }
  if (item.type === "photo" && isPrivateBlobUrl(item.url)) {
    return { ...publicItem, url: privatePhotoDeliveryUrl(item) };
  }
  return publicItem;
}

export async function getInitialPublicMedia(type?: MediaItem["type"], profileId = defaultProfileId, savedMedia?: MediaItem[]): Promise<MediaPage> {
  if (usesDatabase) {
    const page = await listDatabaseMediaPage({ type, limit: galleryPageSize });
    return { ...page, media: page.media.map(withPublicDelivery) };
  }
  const saved = savedMedia ?? await readMedia();
  const media = saved.filter((item) => (!usesLocalStorage || mediaProfileId(item) === profileId) && (item.visibility ?? "public") === "public");
  const availableMedia = saved.length || usesLocalStorage ? media : demoMedia;
  const filtered = availableMedia
    .filter((item) => !type || item.type === type)
    .map(withPublicDelivery);
  if (usesLocalStorage) return paginateMedia(filtered);
  const known = filtered.filter((item) => typeof item.fileSizeBytes === "number");
  return { media: filtered, nextCursor: null, totalCount: filtered.length, photoCount: filtered.filter((item) => item.type === "photo").length, videoCount: filtered.filter((item) => item.type === "video").length, knownSizeCount: known.length, knownStorageBytes: known.reduce((total, item) => total + (item.fileSizeBytes ?? 0), 0) };
}
