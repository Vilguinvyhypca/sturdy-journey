"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { Profile } from "@/lib/profile-types";

export function ProfileForm({ profile, photos = [] }: { profile?: Profile; photos?: { id: string; title: string }[] }) {
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const router = useRouter();
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setSaving(true);
    setError("");
    setSaved(false);
    try {
      const response = await fetch("/api/profiles", {
        method: profile ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: profile?.id, name: form.get("name"), slug: form.get("slug"), bio: form.get("bio"),
          handle: form.get("handle"), avatarMediaId: form.get("avatarMediaId") ?? "",
          socialLinks: String(form.get("socialLinks") ?? "").split("\n").map((link) => link.trim()).filter(Boolean),
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Could not save profile.");
      if (profile) {
        setSaved(true);
        router.refresh();
      } else {
        router.push(`/admin/profiles/${data.profile.slug}`);
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not save profile.");
    } finally {
      setSaving(false);
    }
  }
  const fieldClass = "mt-1 block w-full rounded-lg border border-slate-300 bg-white p-3 text-slate-900";
  return <form onSubmit={save} className="space-y-4">
    <label className="block font-semibold">Display name<input name="name" required maxLength={100} defaultValue={profile?.name} className={fieldClass} /></label>
    <label className="block font-semibold">Profile URL name<input name="slug" required pattern="[a-z0-9]+(-[a-z0-9]+)*" maxLength={60} readOnly={Boolean(profile)} defaultValue={profile?.slug} placeholder="jane-doe" className={fieldClass} /><span className="text-sm font-normal text-slate-500">Used in /p/name. This stays fixed to preserve shared links.</span></label>
    <label className="block font-semibold">Social handle<input name="handle" maxLength={100} defaultValue={profile?.handle} placeholder="@jane" className={fieldClass} /></label>
    <label className="block font-semibold">Biography<textarea name="bio" maxLength={1000} rows={4} defaultValue={profile?.bio} className={fieldClass} /></label>
    <label className="block font-semibold">Social links<textarea name="socialLinks" rows={3} defaultValue={profile?.socialLinks.join("\n")} placeholder="https://www.instagram.com/your-profile/" className={fieldClass} /><span className="text-sm font-normal text-slate-500">One HTTPS link per line, up to eight.</span></label>
    {profile && <div className="block font-semibold"><label htmlFor="profile-photo">Profile photo</label><select id="profile-photo" name="avatarMediaId" defaultValue={photos.some((photo) => photo.id === profile.avatarMediaId) ? profile.avatarMediaId : ""} className={fieldClass}><option value="">Use initials</option>{photos.map((photo) => <option key={photo.id} value={photo.id}>{photo.title}</option>)}</select><span className="mt-1 block text-sm font-normal text-slate-500">Choose a public photo already uploaded to this profile.</span><Link href={`/admin/profiles/${profile.slug}#profile-media-library`} className="mt-2 inline-flex rounded-lg border border-indigo-300 px-3 py-2 text-sm font-bold text-indigo-700 hover:bg-indigo-50">Upload a profile photo ↓</Link><span className="mt-2 block text-sm font-normal text-slate-500">After uploading, make the photo public, then return here and select it.</span></div>}
    {saved && <p role="status" className="text-emerald-700">Profile saved.</p>}
    {error && <p role="alert" className="text-rose-700">{error}</p>}
    <button disabled={saving} className="rounded-xl bg-indigo-600 px-5 py-3 font-bold text-white disabled:opacity-50">{saving ? "Saving…" : profile ? "Save profile" : "Create profile"}</button>
  </form>;
}
