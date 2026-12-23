import type { MediaItem } from "@/lib/media";
import { AlbumPicker } from "./AlbumPicker";
import { MediaDetails } from "./MediaDetails";
import { MediaEditor } from "./MediaEditor";
import { ShareMediaButton } from "./ShareMediaButton";
import type { Profile } from "@/lib/profile-types";
import { mediaSharePath } from "@/lib/media-share";

export function PhotoViewer({ item, onClose, onDelete, onOrganize, onUpdate, profile, profileAvatarMediaId, onProfilePhotoChange }: { item: MediaItem; onClose: () => void; onDelete?: () => void; onOrganize?: (albumIds: string[], albumName: string) => void; onUpdate?: (item: MediaItem) => void; profile?: Profile; profileAvatarMediaId?: string; onProfilePhotoChange?: (mediaId: string) => void }) {
  return <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/80 p-5" onClick={onClose}>
    <div className="max-h-[calc(100dvh-2.5rem)] max-w-4xl overflow-y-auto overscroll-contain rounded-2xl bg-white" onClick={(event) => event.stopPropagation()}>
      <img src={item.url} alt={item.title} className="max-h-[75vh] w-full rounded-t-2xl bg-black object-contain" />
      <MediaDetails item={item} />
      <div className="flex flex-wrap items-center justify-end gap-2 p-4"><ShareMediaButton mediaId={item.id} href={mediaSharePath(item, profile ?? null)} title={item.title} />{onUpdate && <MediaEditor item={item} onSaved={onUpdate} profile={profile} isProfilePhoto={profileAvatarMediaId === item.id} onProfilePhotoChange={onProfilePhotoChange} />}{onOrganize && <AlbumPicker item={item} onSaved={onOrganize} />}{onDelete && <button onClick={onDelete} className="rounded-lg px-3 py-2 text-rose-600 hover:bg-rose-50">Delete</button>}<button onClick={onClose} className="rounded-lg px-3 py-2 text-slate-600 hover:bg-slate-100">Close</button></div>
    </div>
  </div>;
}
