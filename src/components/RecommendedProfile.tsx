import Image from "next/image";
import Link from "next/link";
import type { Profile } from "@/lib/profile-types";

export function RecommendedProfile({ profile, avatarUrl }: { profile: Profile; avatarUrl?: string }) {
  const initials = profile.name.split(/\s+/).slice(0, 2).map((part) => Array.from(part)[0]).join("");

  return <section aria-labelledby="recommended-profiles-heading" className="mx-auto max-w-6xl px-5 pb-10 sm:px-8">
    <h2 id="recommended-profiles-heading" className="mb-4 text-xl font-bold text-slate-900">Accounts you may like</h2>
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
      <Link href={`/p/${profile.slug}`} className="flex items-center gap-4 rounded-2xl border border-slate-200 bg-white p-4 text-slate-900 transition hover:border-indigo-400 hover:shadow-sm focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-indigo-600">
        {avatarUrl ? <Image src={avatarUrl} alt={`${profile.name} profile photo`} width={64} height={64} unoptimized className="h-16 w-16 shrink-0 rounded-full object-cover" /> : <span aria-hidden="true" className="grid h-16 w-16 shrink-0 place-items-center rounded-full bg-indigo-100 text-lg font-bold text-indigo-800">{initials}</span>}
        <span className="min-w-0">
          <span className="block truncate font-bold">{profile.name}</span>
          {profile.handle && <span className="mt-1 block truncate text-sm font-semibold text-indigo-700">{profile.handle}</span>}
          {profile.bio && <span className="mt-1 block line-clamp-2 text-sm text-slate-600">{profile.bio}</span>}
          <span className="mt-2 block text-sm font-semibold text-indigo-700">View profile →</span>
        </span>
      </Link>
    </div>
  </section>;
}
