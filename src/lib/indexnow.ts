import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { getSiteUrl } from "@/lib/site-url";

const keyFileName = "4055189498970c010608f59a056526b9.txt";
const siteHost = "hymecymeyseh.fun";

export function indexNowUrl(path: string) {
  return new URL(path, getSiteUrl()).toString();
}

export function notifyIndexNow(urls: string[]) {
  const siteUrl = getSiteUrl();
  if (process.env.NODE_ENV !== "production" || siteUrl.hostname !== siteHost) return;

  const urlList = [...new Set(urls)].filter((value) => {
    try {
      const url = new URL(value);
      return url.origin === siteUrl.origin;
    } catch {
      return false;
    }
  });
  if (!urlList.length) return;

  void (async () => {
    const key = (await readFile(join(process.cwd(), "public", keyFileName), "utf8")).trim();
    if (key !== keyFileName.slice(0, -4)) throw new Error("IndexNow key file does not match its filename.");

    const response = await fetch("https://api.indexnow.org/indexnow", {
      method: "POST",
      headers: { "Content-Type": "application/json; charset=utf-8" },
      body: JSON.stringify({
        host: siteUrl.host,
        key,
        keyLocation: new URL(`/${keyFileName}`, siteUrl).toString(),
        urlList,
      }),
      signal: AbortSignal.timeout(5_000),
    });
    if (!response.ok) throw new Error(`IndexNow returned HTTP ${response.status}.`);
  })().catch((error: unknown) => {
    console.warn("IndexNow notification failed.", error instanceof Error ? error.message : "Unknown error");
  });
}
