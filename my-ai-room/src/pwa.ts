/**
 * Installable-app (PWA) assets: web manifest, icons, service worker.
 *
 * Public on purpose: none of this carries room data. The service worker
 * caches nothing. It only shows a "no connection" page when opening the
 * app offline, so messages never sit in a cache and a deploy is picked
 * up on the next launch.
 */

import { APP_ICONS } from "./icons.js";

const MANIFEST = JSON.stringify({
  id: "/",
  name: "AI 비서 단톡방",
  short_name: "AI 비서 단톡방",
  lang: "ko",
  start_url: "/",
  scope: "/",
  display: "standalone",
  background_color: "#bacee0",
  theme_color: "#f7f8fa",
  icons: [
    { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
    { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
    { src: "/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
  ],
});

const OFFLINE_PAGE =
  '<!doctype html><html lang="ko"><head><meta charset="utf-8">' +
  '<meta name="viewport" content="width=device-width, initial-scale=1">' +
  "<title>AI 비서 단톡방</title><style>body{margin:0;min-height:100vh;display:flex;flex-direction:column;" +
  "align-items:center;justify-content:center;gap:16px;background:#bacee0;color:#1f2933;" +
  "font-family:sans-serif;font-size:16px}button{border:0;border-radius:999px;padding:12px 20px;" +
  "font:inherit;font-weight:650;background:#3b1e1e;color:#fff}</style></head><body>" +
  "<div>인터넷 연결이 없어요.</div>" +
  '<button onclick="location.reload()">다시 시도</button></body></html>';

const SERVICE_WORKER = `
const OFFLINE_PAGE = ${JSON.stringify(OFFLINE_PAGE)};
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (event) => {
  // Page loads only; API calls and uploads are left untouched.
  if (event.request.mode !== "navigate") return;
  event.respondWith(
    fetch(event.request).catch(
      () => new Response(OFFLINE_PAGE, {
        status: 503,
        headers: { "content-type": "text/html; charset=utf-8" },
      }),
    ),
  );
});
self.addEventListener("push", (event) => {
  event.waitUntil((async () => {
    const data = event.data ? event.data.json() : {};
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    // Already looking at the chat: the message is on screen.
    if (!data.force && windows.some((w) => w.visibilityState === "visible")) return;
    await self.registration.showNotification(data.title || "AI 비서 단톡방", {
      body: data.body || "새 글이 있어요.",
      tag: data.tag || "message",
      icon: "/icon-192.png",
      badge: "/badge-96.png",
    });
  })());
});
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    if (windows.length) await windows[0].focus();
    else await self.clients.openWindow("/");
  })());
});
`;

/** The app asset at this path, or null when it is not one. */
export function pwaAssetResponse(request: Request, pathname: string): Response | null {
  if (request.method !== "GET" && request.method !== "HEAD") return null;
  let body: string | Uint8Array;
  let contentType: string;
  let cacheControl = "no-cache";
  if (pathname === "/manifest.webmanifest") {
    body = MANIFEST;
    contentType = "application/manifest+json; charset=utf-8";
  } else if (pathname === "/sw.js") {
    body = SERVICE_WORKER;
    contentType = "text/javascript; charset=utf-8";
  } else if (Object.hasOwn(APP_ICONS, pathname)) {
    body = Uint8Array.from(atob(APP_ICONS[pathname]), (c) => c.charCodeAt(0));
    contentType = "image/png";
    cacheControl = "public, max-age=86400";
  } else {
    return null;
  }
  return new Response(request.method === "HEAD" ? null : body, {
    headers: {
      "content-type": contentType,
      "cache-control": cacheControl,
      "x-content-type-options": "nosniff",
    },
  });
}
