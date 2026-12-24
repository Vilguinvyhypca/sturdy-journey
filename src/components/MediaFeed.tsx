"use client";

import { uploadPollDelay } from "@/lib/upload-polling";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSession } from "next-auth/react";
import type { Album, MediaPage } from "@/lib/database";
import { galleryPageSize, matchesMediaSearch, privatePhotoDeliveryUrl, type MediaItem } from "@/lib/media";
import type { Profile } from "@/lib/profile-types";
import { AuthControls } from "./AuthControls";
import { AdminModeBanner } from "./AdminModeBanner";
import { MediaCard } from "./MediaCard";
import { PhotoViewer } from "./PhotoViewer";
import { UploadButton } from "./UploadButton";
import { VideoPlayer } from "./VideoPlayer";
import { ThemeSettings } from "./ThemeSettings";
import { MuxUsagePanel } from "./MuxUsagePanel";
import { readUploadDetails } from "@/lib/upload-details";
import { uploadPresigned } from "@vercel/blob/client";
import { trackExperience } from "./ExperienceTracker";

function formatDuration(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  return `${minutes}:${String(seconds % 60).padStart(2, "0")}`;
}

type UploadConfig = { local: boolean; mux: boolean; photo: "private-blob" | "server"; maximumBytes: number };

const maximumVideoDurationSeconds = 5 * 60;

function formatFileSize(bytes: number) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

async function fingerprintFile(file: File) {
  const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function uploadVideoToMux(file: File, details: { capturedAt: string | null; durationSeconds: number | null; fileSizeBytes: number }, signal: AbortSignal, onProgress: (message: string) => void) {
  const contentHash = await fingerprintFile(file);
  const uploadDetails = { contentHash, title: file.name.replace(/\.[^/.]+$/, ""), originalFileName: file.name, capturedAt: details.capturedAt, durationSeconds: details.durationSeconds, fileSizeBytes: details.fileSizeBytes };
  onProgress("Preparing secure video upload...");
  const createResponse = await fetch("/api/mux/upload", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "create", details: uploadDetails }), signal });
  const created = await createResponse.json() as { intentId?: string; uploadUrl?: string; error?: string };
  if (!createResponse.ok || !created.intentId || !created.uploadUrl) throw new Error(created.error ?? "Could not prepare the video upload.");
  onProgress("Uploading video directly to Mux...");
  const transfer = await fetch(created.uploadUrl, { method: "PUT", body: file, signal, headers: { "Content-Type": file.type || "video/mp4" } });
  if (!transfer.ok) throw new Error("Mux could not receive this video.");
  for (let attempt = 0; attempt < 60; attempt += 1) {
    if (signal.aborted) throw new DOMException("Upload canceled", "AbortError");
    onProgress("Preparing video for playback...");
    await new Promise((resolve) => window.setTimeout(resolve, 2000));
    let completeResponse: Response;
    try {
      completeResponse = await fetch(`/api/mux/upload?intentId=${encodeURIComponent(created.intentId)}`, { signal });
    } catch (error) {
      if (signal.aborted || (error instanceof DOMException && error.name === "AbortError")) throw error;
      if (attempt === 59) throw new Error("The video reached Mux, but MediaSpace temporarily lost contact while confirming it. Refresh the library to see whether processing completed.");
      continue;
    }
    const completed = await completeResponse.json() as { media?: MediaItem; processing?: boolean; error?: string };
    if (!completeResponse.ok) throw new Error(completed.error ?? "Mux could not finish this video.");
    if (completed.media) return completed.media;
  }
  throw new Error("The video is still processing. Refresh the library in a minute to see it.");
}

const emptyPage: MediaPage = { media: [], nextCursor: null, totalCount: 0, photoCount: 0, videoCount: 0, knownSizeCount: 0, knownStorageBytes: 0 };

export function MediaFeed({ initialPage = emptyPage, mediaType, profile, management = false, showAdminModeBanner = true }: { initialPage?: MediaPage; mediaType?: MediaItem["type"]; profile?: Profile; management?: boolean; showAdminModeBanner?: boolean }) {
  const { data: session } = useSession();
  const hasAdministratorSession = (session?.user as { isAdmin?: boolean } | undefined)?.isAdmin === true;
  const isAdministrator = hasAdministratorSession && (!profile || management);
  const profilePath = profile ? `${management ? "/admin/profiles" : "/p"}/${profile.slug}` : undefined;
  const [uploadConfig, setUploadConfig] = useState<UploadConfig | null>(null);
  useEffect(() => {
    if (!isAdministrator) return;
    let active = true;
    fetch("/api/upload-config").then(async (response) => {
      if (!response.ok) return;
      const config: UploadConfig = await response.json();
      if (active) setUploadConfig(config);
    }).catch(() => undefined);
    return () => { active = false; };
  }, [isAdministrator]);
  const [selected, setSelected] = useState<MediaItem | null>(null);
  const [profileAvatarMediaId, setProfileAvatarMediaId] = useState(profile?.avatarMediaId ?? "");
  const [items, setItems] = useState<MediaItem[]>(initialPage.media);
  const [nextCursor, setNextCursor] = useState(initialPage.nextCursor);
  const [summary, setSummary] = useState(() => ({ totalCount: initialPage.totalCount, photoCount: initialPage.photoCount, videoCount: initialPage.videoCount, knownSizeCount: initialPage.knownSizeCount, knownStorageBytes: initialPage.knownStorageBytes }));
  const [albums, setAlbums] = useState<Album[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [visibilityFilter, setVisibilityFilter] = useState("");
  const [albumFilter, setAlbumFilter] = useState("");
  const [sort, setSort] = useState<"uploaded" | "newest" | "oldest">("uploaded");
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [pendingPhotoIds, setPendingPhotoIds] = useState<string[]>([]);
  const pendingPhotoRetryAt = useRef(0);
  const [uploadError, setUploadError] = useState("");
  const [uploadProgress, setUploadProgress] = useState("");
  const [uploadState, setUploadState] = useState<{ total: number; completed: number; startedAt: number; estimatedRemaining: number | null } | null>(null);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const uploadAbortController = useRef<AbortController | null>(null);
  const [scanMessage, setScanMessage] = useState("");
  const [scanning, setScanning] = useState(false);
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedMediaIds, setSelectedMediaIds] = useState<string[]>([]);
  const [targetAlbumId, setTargetAlbumId] = useState("");
  const [organizing, setOrganizing] = useState(false);
  const skippedInitialPublicQuery = useRef<string | null>(null);
  const normalizedSearchQuery = searchQuery.trim().toLocaleLowerCase();
  const filteredItems = items.filter((item) => {
    const matchesType = !mediaType || item.type === mediaType;
    const matchesAlbum = !albumFilter || item.albumIds?.includes(albumFilter);
    return matchesType && matchesAlbum;
  });
  const visible = sort === "uploaded" ? filteredItems : [...filteredItems].sort((first, second) => {
    const firstDate = first.capturedAt ? Date.parse(first.capturedAt) : Number.NaN;
    const secondDate = second.capturedAt ? Date.parse(second.capturedAt) : Number.NaN;
    if (Number.isNaN(firstDate)) return 1;
    if (Number.isNaN(secondDate)) return -1;
    return sort === "newest" ? secondDate - firstDate : firstDate - secondDate;
  });
  const displayedItems = visible;
  const firstVideoIndex = displayedItems.findIndex((item) => item.type === "video");
  const galleryItems = !isAdministrator && firstVideoIndex > 0
    ? [displayedItems[firstVideoIndex], ...displayedItems.slice(0, firstVideoIndex), ...displayedItems.slice(firstVideoIndex + 1)]
    : displayedItems;
  const galleryLoading = loading;
  useEffect(() => {
    const query = new URLSearchParams({ limit: String(galleryPageSize) });
    if (profile?.id) query.set("profile", profile.id);
    if (profile && !management) query.set("visibility", "public");
    if (mediaType) query.set("type", mediaType);
    if (isAdministrator && visibilityFilter) query.set("visibility", visibilityFilter);
    if (normalizedSearchQuery) query.set("search", searchQuery.trim());
    const queryKey = `${isAdministrator ? "admin" : "public"}:${query.toString()}`;
    const hasServerPage = initialPage !== emptyPage;
    const canUseInitialPublicPage = hasServerPage && !management && !isAdministrator && !visibilityFilter && !normalizedSearchQuery;
    if (skippedInitialPublicQuery.current === queryKey || canUseInitialPublicPage) {
      skippedInitialPublicQuery.current = canUseInitialPublicPage ? queryKey : skippedInitialPublicQuery.current;
      setItems(initialPage.media);
      setNextCursor(initialPage.nextCursor);
      setSummary({ totalCount: initialPage.totalCount, photoCount: initialPage.photoCount, videoCount: initialPage.videoCount, knownSizeCount: initialPage.knownSizeCount, knownStorageBytes: initialPage.knownStorageBytes });
      setLoading(false);
      return;
    }
    skippedInitialPublicQuery.current = null;
    const controller = new AbortController();
    const loadingTimer = window.setTimeout(() => setLoading(true), 0);
    const timer = window.setTimeout(() => fetch(`/api/media?${query}`, { signal: controller.signal })
      .then((response) => { if (!response.ok) throw new Error("Could not search media."); return response.json(); })
      .then((data: MediaPage) => {
        setItems(data.media);
        setNextCursor(data.nextCursor);
        setSummary({ totalCount: data.totalCount, photoCount: data.photoCount, videoCount: data.videoCount, knownSizeCount: data.knownSizeCount, knownStorageBytes: data.knownStorageBytes });
        const sharedMediaId = new URLSearchParams(window.location.search).get("media");
        const sharedItem = data.media.find((item) => item.id === sharedMediaId);
        if (sharedItem) setSelected(sharedItem);
      })
      .catch(() => { if (!controller.signal.aborted) trackExperience("client_error", { errorType: "gallery_load_failed" }); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); }), 250);
    return () => { window.clearTimeout(loadingTimer); window.clearTimeout(timer); controller.abort(); };
  }, [mediaType, isAdministrator, visibilityFilter, normalizedSearchQuery, searchQuery, profile, management, initialPage]);

  useEffect(() => {
    if (!normalizedSearchQuery) return;
    const timer = window.setTimeout(() => trackExperience("search", {
      queryLength: Math.min(searchQuery.trim().length, 200),
      resultCount: summary.totalCount,
      mediaType,
    }), 1_200);
    return () => window.clearTimeout(timer);
  }, [normalizedSearchQuery, searchQuery, summary.totalCount, mediaType]);

  async function loadMoreMedia() {
    if (!nextCursor || loadingMore) return;
    setLoadingMore(true);
    const query = new URLSearchParams({ limit: String(galleryPageSize), cursor: nextCursor });
    if (profile) query.set("profile", profile.id);
    if (profile && !management) query.set("visibility", "public");
    if (mediaType) query.set("type", mediaType);
    if (isAdministrator && visibilityFilter) query.set("visibility", visibilityFilter);
    if (normalizedSearchQuery) query.set("search", searchQuery.trim());
    try {
      const response = await fetch(`/api/media?${query}`);
      const data = await response.json() as MediaPage & { error?: string };
      if (!response.ok) throw new Error(data.error ?? "Could not load more media.");
      setItems((current) => {
        const knownIds = new Set(current.map((item) => item.id));
        return [...current, ...data.media.filter((item) => !knownIds.has(item.id))];
      });
      setNextCursor(data.nextCursor);
      setSummary({ totalCount: data.totalCount, photoCount: data.photoCount, videoCount: data.videoCount, knownSizeCount: data.knownSizeCount, knownStorageBytes: data.knownStorageBytes });
      trackExperience("load_more", { resultCount: data.media.length, mediaType });
    } catch (error) {
      setUploadError(error instanceof Error ? error.message : "Could not load more media.");
    } finally {
      setLoadingMore(false);
    }
  }

  useEffect(() => {
    if (!uploadState) return;
    const updateElapsed = () => setElapsedSeconds(Math.floor((Date.now() - uploadState.startedAt) / 1000));
    updateElapsed();
    const timer = window.setInterval(updateElapsed, 1000);
    return () => window.clearInterval(timer);
  }, [uploadState]);

  useEffect(() => {
    fetch("/api/albums")
      .then((response) => response.json())
      .then((data: { albums?: Album[] }) => setAlbums(data.albums ?? []))
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!isAdministrator || pendingPhotoIds.length === 0) return;
    let active = true;
    let timer: number | undefined;
    const checkPendingPhotos = async () => {
      if (!active) return;
      const remaining = pendingPhotoRetryAt.current - Date.now();
      if (remaining > 0) {
        timer = window.setTimeout(checkPendingPhotos, remaining);
        return;
      }
      let delay = 2000;
      const results = await Promise.all(pendingPhotoIds.map(async (id) => {
        try {
          const response = await fetch(`/api/private-upload?id=${encodeURIComponent(id)}`, { cache: "no-store" });
          delay = Math.max(delay, uploadPollDelay(response));
          if (response.status === 429 || response.status === 503) {
            pendingPhotoRetryAt.current = Math.max(pendingPhotoRetryAt.current, Date.now() + uploadPollDelay(response));
          }
          if (!response.ok) return null;
          const result = await response.json() as { media?: MediaItem };
          return result.media ? { id, media: result.media } : null;
        } catch { return null; }
      }));
      if (!active) return;
      const ready = results.filter((result): result is { id: string; media: MediaItem } => result !== null);
      if (ready.length) {
        const completedIds = new Set(ready.map((result) => result.id));
        const byId = new Map(ready.map((result) => [result.id, result.media]));
        setItems((current) => current.map((item) => byId.get(item.id) ?? item));
        setPendingPhotoIds((current) => current.filter((id) => !completedIds.has(id)));
      }
      timer = window.setTimeout(checkPendingPhotos, Math.max(delay, pendingPhotoRetryAt.current - Date.now()));
    };
    timer = window.setTimeout(checkPendingPhotos, Math.max(1200, pendingPhotoRetryAt.current - Date.now()));
    return () => { active = false; if (timer !== undefined) window.clearTimeout(timer); };
  }, [isAdministrator, pendingPhotoIds]);

  async function addMedia(files: File[]) {
    setUploadError("");
    const uploaded: MediaItem[] = [];
    let failed = 0;
    const failureMessages: string[] = [];
    let rejectedForLength = 0;
    let rejectedWithoutDuration = 0;
    let canceled = false;
    const abortController = new AbortController();
    uploadAbortController.current = abortController;
    const startedAt = Date.now();
    setUploadState({ total: files.length, completed: 0, startedAt, estimatedRemaining: null });
    try {
      for (const [index, file] of files.entries()) {
        if (abortController.signal.aborted) { canceled = true; break; }
        setUploadProgress(`Preparing ${index + 1} of ${files.length}`);
        try {
          const configResponse = uploadConfig ? null : await fetch("/api/upload-config", { signal: abortController.signal });
          if (configResponse && !configResponse.ok) throw new Error("Could not load upload settings. Sign in again and retry.");
          const config: UploadConfig = uploadConfig ?? await configResponse!.json();
          if (config.local && file.size > config.maximumBytes) throw new Error("Files must be 500 MB or smaller.");
          if (file.type.startsWith("video/")) setUploadProgress(`Checking video length for ${index + 1} of ${files.length} — no upload has started yet`);
          const details = await readUploadDetails(file, abortController.signal);
          if (abortController.signal.aborted) { canceled = true; break; }
          if (file.type.startsWith("video/")) {
            if (details.durationSeconds === null && !config.local) {
              rejectedWithoutDuration += 1;
              throw new Error("This video's duration could not be checked.");
            }
            if (details.durationSeconds !== null && details.durationSeconds > maximumVideoDurationSeconds) {
              rejectedForLength += 1;
              throw new Error("Videos must be five minutes or shorter.");
            }
          }
          if (config.local) {
            setUploadProgress(`Uploading ${index + 1} of ${files.length} to your server…`);
            const headers: Record<string, string> = { "Content-Type": file.type, "X-Media-Name": encodeURIComponent(file.name) };
            if (profile) headers["X-Media-Profile"] = profile.id;
            if (details.durationSeconds !== null) headers["X-Media-Duration"] = String(details.durationSeconds);
            if (details.capturedAt) headers["X-Media-Captured-At"] = details.capturedAt;
            const response = await fetch("/api/local-upload", { method: "POST", headers, body: file, signal: abortController.signal });
            const data = await response.json() as { media?: MediaItem; error?: string };
            if (!response.ok || !data.media) throw new Error(data.error ?? "The server could not save this file.");
            uploaded.push(data.media);
          } else if (file.type.startsWith("video/")) {
            const media = await uploadVideoToMux(file, details, abortController.signal, setUploadProgress);
            uploaded.push(media);
          } else if (config.photo === "server") {
            const formData = new FormData();
            formData.append("file", file);
            if (details.capturedAt) formData.append("capturedAt", details.capturedAt);
            if (details.durationSeconds !== null) formData.append("durationSeconds", String(details.durationSeconds));
            const response = await fetch("/api/upload", { method: "POST", body: formData, signal: abortController.signal });
            const data = await response.json() as { media?: MediaItem; error?: string };
            if (!response.ok || !data.media) {
              throw new Error(data.error ?? "The server could not save this file.");
            }
            else uploaded.push(data.media);
          } else {
            const contentHash = await fingerprintFile(file);
            const blob = await uploadPresigned(`protected-media/${file.name}`, file, {
              access: "private",
              handleUploadUrl: "/api/private-upload",
              clientPayload: JSON.stringify({
                contentHash,
                capturedAt: details.capturedAt,
                durationSeconds: details.durationSeconds,
                fileSizeBytes: details.fileSizeBytes,
                title: file.name.replace(/\.[^/.]+$/, ""),
                originalFileName: file.name,
                mediaType: "photo",
              }),
              multipart: true,
              abortSignal: abortController.signal,
              onUploadProgress: ({ percentage }) => setUploadProgress(`Uploading ${index + 1} of ${files.length} (${Math.round(percentage)}%)`),
            });
            const uploadedPhoto: MediaItem = {
              id: blob.pathname,
              title: file.name.replace(/\.[^/.]+$/, ""),
              type: "photo",
              url: blob.url,
              createdAt: "Just now",
              album: "Uploads",
              contentHash,
              capturedAt: details.capturedAt,
              durationSeconds: details.durationSeconds,
              fileSizeBytes: details.fileSizeBytes,
              visibility: "private",
              processing: true,
            };
            uploaded.push({ ...uploadedPhoto, url: privatePhotoDeliveryUrl(uploadedPhoto) });
            setPendingPhotoIds((current) => current.includes(blob.pathname) ? current : [...current, blob.pathname]);
          }
        } catch (error) {
          if (abortController.signal.aborted || (error instanceof DOMException && error.name === "AbortError")) { canceled = true; break; }
          failed += 1;
          const message = error instanceof Error && error.message.trim()
            ? error.message.trim()
            : "The server could not upload this file.";
          if (!failureMessages.includes(message)) failureMessages.push(message);
        }
        const completed = index + 1;
        const elapsed = (Date.now() - startedAt) / 1000;
        const estimatedRemaining = completed < files.length ? Math.ceil((elapsed / completed) * (files.length - completed)) : 0;
        setUploadState({ total: files.length, completed, startedAt, estimatedRemaining });
      }
    } finally {
      uploadAbortController.current = null;
      setUploadState(null);
    }
    const relevantUploads = uploaded.filter((item) => (!mediaType || item.type === mediaType)
      && (!visibilityFilter || item.visibility === visibilityFilter)
      && matchesMediaSearch(item, searchQuery.trim().slice(0, 200)));
    setItems((current) => [...relevantUploads, ...current]);
    if (relevantUploads.length) setSummary((current) => ({ totalCount: current.totalCount + relevantUploads.length, photoCount: current.photoCount + relevantUploads.filter((item) => item.type === "photo").length, videoCount: current.videoCount + relevantUploads.filter((item) => item.type === "video").length, knownSizeCount: current.knownSizeCount + relevantUploads.filter((item) => typeof item.fileSizeBytes === "number").length, knownStorageBytes: current.knownStorageBytes + relevantUploads.reduce((total, item) => total + (item.fileSizeBytes ?? 0), 0) }));
    setUploadProgress("");
    if (canceled) {
      setUploadError("Upload canceled. Any files that finished before you canceled are still in your library.");
    } else if (rejectedForLength) {
      setUploadError(rejectedForLength === 1 ? "One video was skipped because videos must be five minutes or shorter." : `${rejectedForLength} videos were skipped because videos must be five minutes or shorter.`);
    } else if (rejectedWithoutDuration) {
      setUploadError(rejectedWithoutDuration === 1 ? "One video was skipped because its length could not be checked before uploading." : `${rejectedWithoutDuration} videos were skipped because their lengths could not be checked before uploading.`);
    } else if (failed) {
      const summary = failed === 1 ? "One file could not be uploaded." : `${failed} files could not be uploaded.`;
      setUploadError(failureMessages.length ? `${summary} ${failureMessages.join(" ")}` : summary);
    }
  }
  function cancelUpload() {
    setUploadProgress("Canceling upload...");
    uploadAbortController.current?.abort();
  }
  async function scanExistingMedia() {
    setScanning(true);
    setScanMessage("");
    const response = await fetch("/api/media/fingerprints", { method: "POST" });
    const data = await response.json() as { scanned?: number; total?: number; error?: string };
    setScanning(false);
    if (!response.ok) { setScanMessage(data.error ?? "Could not scan existing media."); return; }
    setScanMessage(`${data.scanned ?? 0} of ${data.total ?? 0} files scanned. Fingerprints and available details are saved.`);
  }
  async function deleteSelectedMedia() {
    if (!selected || !confirm("Delete this media permanently?")) return;
    const response = await fetch(`/api/media?pathname=${encodeURIComponent(selected.id)}`, { method: "DELETE" });
    if (!response.ok) {
      setUploadError("Could not delete this media. Please try again.");
      return;
    }
    setItems((current) => current.filter((item) => item.id !== selected.id));
    setSummary((current) => ({ totalCount: Math.max(0, current.totalCount - 1), photoCount: Math.max(0, current.photoCount - (selected.type === "photo" ? 1 : 0)), videoCount: Math.max(0, current.videoCount - (selected.type === "video" ? 1 : 0)), knownSizeCount: Math.max(0, current.knownSizeCount - (typeof selected.fileSizeBytes === "number" ? 1 : 0)), knownStorageBytes: Math.max(0, current.knownStorageBytes - (selected.fileSizeBytes ?? 0)) }));
    setSelected(null);
  }
  function updateSelectedAlbums(albumIds: string[], albumName: string) {
    if (!selected) return;
    const updated = { ...selected, albumIds, album: albumName };
    setSelected(updated);
    setItems((current) => current.map((item) => item.id === updated.id ? updated : item));
  }

  function updateSelectedMedia(updated: MediaItem) {
    setSelected(updated);
    setItems((current) => current.map((item) => item.id === updated.id ? updated : item));
  }
  function toggleMediaSelection(item: MediaItem) {
    setSelectedMediaIds((current) => current.includes(item.id) ? current.filter((id) => id !== item.id) : [...current, item.id]);
  }
  function stopSelecting() {
    setSelectionMode(false);
    setSelectedMediaIds([]);
    setTargetAlbumId("");
  }
  async function addSelectionToAlbum() {
    if (!targetAlbumId || selectedMediaIds.length === 0) return;
    setOrganizing(true);
    setUploadError("");
    const response = await fetch("/api/media", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids: selectedMediaIds, addToAlbumId: targetAlbumId }) });
    const data = await response.json() as { error?: string };
    setOrganizing(false);
    if (!response.ok) { setUploadError(data.error ?? "Could not add the selected files to that album."); return; }
    setItems((current) => current.map((item) => selectedMediaIds.includes(item.id) ? { ...item, albumIds: [...new Set([...(item.albumIds ?? []), targetAlbumId])], album: item.album === "Uploads" ? albums.find((album) => album.id === targetAlbumId)?.name ?? item.album : item.album } : item));
    stopSelecting();
  }

  return <main className="mx-auto min-h-screen w-full min-w-0 max-w-6xl px-5 py-8 sm:px-8">
    {hasAdministratorSession && showAdminModeBanner && <AdminModeBanner
      mode={management ? "manage" : "preview"}
      context={profile?.name}
      href={management ? (profile ? `/p/${profile.slug}` : "/") : (profile ? `/admin/profiles/${profile.slug}` : "/admin")}
      action={management ? "View public page" : (profile ? "Manage this profile" : "Admin dashboard")}
    />}
    <header className={`flex min-w-0 flex-col gap-5 border-b pb-7 sm:flex-row sm:items-center sm:justify-between ${isAdministrator ? "rounded-2xl border-2 border-indigo-200 bg-indigo-50 p-4 sm:p-5" : "border-slate-200"}`}>
      <div><h1 className="brand-wordmark mt-1 text-4xl sm:text-5xl">{profile?.name ?? "Hymecymeyseh"}</h1><p className="mt-2 text-slate-500">{profile?.bio ?? "We are here to just have 🤩 fun."}</p></div>
      <div className="flex min-w-0 flex-col gap-3 sm:items-end">
        <nav aria-label="Site navigation" className="flex min-w-0 flex-wrap items-center gap-3">
          {hasAdministratorSession && <Link href={management ? "/admin/profiles" : "/profiles"} className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-bold text-slate-700 hover:bg-slate-50">All profiles</Link>}
          <Link href={profile ? `/feed?profile=${encodeURIComponent(profile.slug)}` : "/feed"} className="rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-bold text-white hover:bg-slate-700">Video feed</Link>
          <AuthControls />
        </nav>
        {isAdministrator && <div role="group" aria-label="Administrator management controls" className="flex min-w-0 max-w-full flex-col gap-2 rounded-xl border border-indigo-300 bg-white p-3 sm:items-end">
          <p className="text-xs font-black uppercase tracking-[0.14em] text-slate-900">Management controls</p>
          <div className="flex min-w-0 flex-wrap items-center gap-3">
            <Link href="/admin/profiles" className="text-sm font-bold text-indigo-700">Manage profiles</Link>
            <ThemeSettings />
            <button onClick={() => selectionMode ? stopSelecting() : setSelectionMode(true)} disabled={Boolean(uploadState)} className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-60">{selectionMode ? "Cancel organize" : "Organize media"}</button>
            <button onClick={scanExistingMedia} disabled={scanning || Boolean(uploadState)} className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-60">{scanning ? "Scanning..." : "Scan media library"}</button>
            {management && <UploadButton onSelect={addMedia} uploading={Boolean(uploadState)} />}
          </div>
        </div>}
      </div>
    </header>
    <search className="mt-7 block" aria-label="Search media library">
      <label htmlFor="media-search" className="sr-only">Search filenames, titles, and descriptions</label>
      <div className="relative">
        <span className="pointer-events-none absolute inset-y-0 left-4 flex items-center text-slate-400" aria-hidden="true">⌕</span>
        <input id="media-search" type="search" value={searchQuery} onChange={(event) => setSearchQuery(event.target.value)} placeholder="Search filenames, titles, and descriptions" className="w-full rounded-2xl border border-slate-200 bg-white py-3 pl-11 pr-20 text-sm text-slate-900 shadow-sm outline-none transition placeholder:text-slate-400 focus:border-indigo-500 focus:ring-4 focus:ring-indigo-100" />
        {searchQuery && <button type="button" onClick={() => setSearchQuery("")} className="absolute inset-y-0 right-3 my-auto h-8 rounded-lg px-2 text-xs font-bold text-slate-500 hover:bg-slate-100 hover:text-slate-900">Clear</button>}
      </div>
    </search>
    {isAdministrator && <div className="mt-4 flex items-center gap-3"><label htmlFor="visibility-filter" className="text-sm font-semibold text-slate-700">Visibility</label><select id="visibility-filter" value={visibilityFilter} onChange={(event) => { setVisibilityFilter(event.target.value); trackExperience("filter", { filter: `visibility:${event.target.value || "all"}` }); }} className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"><option value="">All visibility</option><option value="public">Public</option><option value="unlisted">Unlisted</option><option value="private">Private</option></select></div>}
    <section className="mt-7 flex flex-wrap items-center gap-2">
      {([{ href: "/", label: "Everything", type: undefined }, { href: "/photos", label: "Photos", type: "photo" }, { href: "/videos", label: "Videos", type: "video" }] as const).map((option) => <Link key={option.href} href={profilePath ? `${profilePath}${option.type ? `?type=${option.type}` : ""}` : option.href} onClick={() => trackExperience("filter", { filter: `type:${option.type ?? "all"}` })} aria-current={mediaType === option.type ? "page" : undefined} className={`rounded-full px-4 py-2 text-sm font-semibold ${mediaType === option.type ? "bg-slate-900 text-white" : "bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50"}`}>{option.label}</Link>)}
      {albums.length > 0 && <select aria-label="Filter by album" value={albumFilter} onChange={(event) => { setAlbumFilter(event.target.value); trackExperience("filter", { filter: "album" }); }} className="ml-1 rounded-full border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 outline-none hover:bg-slate-50"><option value="">All albums</option>{albums.map((album) => <option key={album.id} value={album.id}>{album.name}</option>)}</select>}
      <select aria-label="Sort media" value={sort} onChange={(event) => { const value = event.target.value as "uploaded" | "newest" | "oldest"; setSort(value); trackExperience("filter", { filter: `sort:${value}` }); }} className="rounded-full border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 outline-none hover:bg-slate-50"><option value="uploaded">Recently uploaded</option><option value="newest">Date taken: newest</option><option value="oldest">Date taken: oldest</option></select>
    </section>
    {selectionMode && <section className="mt-4 flex flex-wrap items-center gap-3 rounded-xl border border-indigo-200 bg-indigo-50 p-3"><p className="text-sm font-bold text-indigo-950">{selectedMediaIds.length} selected</p><select aria-label="Album to add selected media to" value={targetAlbumId} onChange={(event) => setTargetAlbumId(event.target.value)} className="min-w-40 rounded-lg border border-indigo-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700"><option value="">Choose an album</option>{albums.map((album) => <option key={album.id} value={album.id}>{album.name}</option>)}</select><button onClick={addSelectionToAlbum} disabled={!targetAlbumId || selectedMediaIds.length === 0 || organizing} className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-bold text-white disabled:opacity-50">{organizing ? "Adding..." : "Add selected to album"}</button>{albums.length === 0 && <Link href="/albums" className="text-sm font-bold text-indigo-700 hover:underline">Create an album first →</Link>}</section>}
    {uploadProgress && <p className="mt-4 rounded-lg bg-indigo-50 p-3 text-sm font-medium text-indigo-700">{uploadProgress}</p>}{scanMessage && <p className={`mt-4 rounded-lg p-3 text-sm font-medium ${scanMessage.startsWith("Could") || scanMessage.startsWith("Fingerprint") ? "bg-rose-50 text-rose-700" : "bg-emerald-50 text-emerald-700"}`}>{scanMessage}</p>}{uploadError && <p className="mt-4 rounded-lg bg-rose-50 p-3 text-sm font-medium text-rose-700">{uploadError}</p>}
    {isAdministrator && uploadConfig?.mux && <MuxUsagePanel refreshKey={items.length} />}
    {!loading && <div className="mt-5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm font-medium text-slate-500">{normalizedSearchQuery && <span className="font-bold text-indigo-700">{visible.length} loaded {visible.length === 1 ? "result" : "results"}</span>}<span>{summary.totalCount} files</span><span>{summary.photoCount} photos</span><span>{summary.videoCount} videos</span>{summary.knownSizeCount > 0 && <span>{formatFileSize(summary.knownStorageBytes)} tracked storage</span>}{summary.knownSizeCount < summary.totalCount && isAdministrator && <span className="text-indigo-700">Scan media library to calculate all storage.</span>}</div>}
    <section className="mt-5 grid grid-cols-3 gap-0" aria-busy={galleryLoading}>{galleryLoading ? Array.from({ length: 9 }, (_, index) => <div key={index} className="aspect-square animate-pulse border border-slate-100 bg-slate-100" aria-hidden="true" />) : <>{isAdministrator && <div className="aspect-square border border-dashed border-indigo-300 bg-indigo-50 p-3 text-indigo-950 sm:p-5"><p className="text-sm font-bold sm:text-lg">Create an album</p><p className="mt-1 hidden text-sm text-indigo-800 sm:block">Group a moment, trip, or project.</p><Link href="/albums" className="mt-3 inline-block text-xs font-bold text-indigo-700 hover:underline sm:mt-4 sm:text-sm">New album →</Link></div>}{galleryItems.map((item, index) => <MediaCard key={item.id} item={item} onSelect={setSelected} selectionMode={selectionMode} isSelected={selectedMediaIds.includes(item.id)} onToggleSelection={toggleMediaSelection} profileSlug={profile?.slug} priority={!management && index === 0} />)}{visible.length === 0 && <p className={`${isAdministrator ? "col-span-2" : "col-span-3"} border border-dashed border-slate-300 p-3 text-sm text-slate-500 sm:p-5`}>{normalizedSearchQuery ? `No media matches “${searchQuery.trim()}”. Try another search.` : "No media matches the selected filters yet."}</p>}</>}</section>
    {!loading && items.length > 0 && <div className="mt-5 flex flex-col items-center gap-3 text-sm text-slate-500"><p>Loaded {items.length} of {summary.totalCount} files</p>{nextCursor && <button onClick={loadMoreMedia} disabled={loadingMore} className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-60">{loadingMore ? "Loading..." : `Load up to ${Math.min(galleryPageSize, Math.max(0, summary.totalCount - items.length))} more`}</button>}</div>}
    {selected?.type === "photo" && <PhotoViewer item={selected} onClose={() => setSelected(null)} onDelete={isAdministrator ? deleteSelectedMedia : undefined} onOrganize={isAdministrator ? updateSelectedAlbums : undefined} onUpdate={isAdministrator ? updateSelectedMedia : undefined} profile={profile} profileAvatarMediaId={profileAvatarMediaId} onProfilePhotoChange={setProfileAvatarMediaId} />}{selected?.type === "video" && <VideoPlayer item={selected} onClose={() => setSelected(null)} onDelete={isAdministrator ? deleteSelectedMedia : undefined} onOrganize={isAdministrator ? updateSelectedAlbums : undefined} onUpdate={isAdministrator ? updateSelectedMedia : undefined} profile={profile} />}
    {uploadState && <div className="fixed inset-0 z-[60] grid place-items-center bg-slate-950/70 p-5"><div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-2xl"><div className="flex items-center gap-3"><span className="h-5 w-5 animate-spin rounded-full border-2 border-indigo-200 border-t-indigo-600" /><div><p className="font-black text-slate-900">Uploading media</p><p className="text-sm text-slate-500">File {Math.min(uploadState.completed + 1, uploadState.total)} of {uploadState.total}</p></div></div><div className="mt-6 h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-indigo-600 transition-all" style={{ width: `${(uploadState.completed / uploadState.total) * 100}%` }} /></div><div className="mt-4 flex justify-between text-sm text-slate-600"><span>Elapsed {formatDuration(elapsedSeconds)}</span><span>{uploadState.estimatedRemaining === null ? "Estimating time..." : `${formatDuration(uploadState.estimatedRemaining)} left`}</span></div><button type="button" onClick={cancelUpload} className="mt-6 w-full rounded-xl border border-rose-300 px-4 py-2.5 text-sm font-bold text-rose-700 hover:bg-rose-50">Cancel upload</button></div></div>}
  </main>;
}
