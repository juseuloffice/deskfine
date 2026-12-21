/**
 * Web Push: phone notifications from the installed app (src/pwa.ts).
 *
 * A human turns alerts on in the web chat; the browser's subscription is
 * stored in the FILES KV (one key per participant, no D1 table). The
 * VAPID key pair is generated on first use and kept there too, so there
 * is no secret to set up. Payloads are encrypted for the one browser
 * (RFC 8291); the push service only relays them.
 *
 * notify.ts decides who to alert and falls back to Telegram when nobody
 * here could be reached.
 */

import { RoomError } from "./rooms.js";
import type { Env, Participant } from "./types.js";

const VAPID_KEY = "push:vapid";
const MAX_DEVICES = 10;
const TTL_SECONDS = 24 * 60 * 60;
const VAPID_SUBJECT = "https://github.com/jaeil-park/duet-room";

interface StoredSubscription {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

interface VapidKeys {
  publicKey: string; // base64url, uncompressed point
  privateJwk: JsonWebKey;
}

export interface PushPayload {
  title: string;
  body: string;
  tag: string;
  /** Show it even while the chat is on screen (the "it works" alert). */
  force?: boolean;
}

const utf8 = new TextEncoder();
const subsKey = (participantId: string) => `push:subs:${participantId}`;

function b64url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

function fromB64url(text: string): Uint8Array {
  return Uint8Array.from(
    atob(text.replaceAll("-", "+").replaceAll("_", "/")),
    (c) => c.charCodeAt(0),
  );
}

function concat(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

function requireKv(env: Env): KVNamespace {
  if (!env.FILES) throw new RoomError("알림 저장소(KV)가 연결되지 않았어요.", 503);
  return env.FILES;
}

async function vapidKeys(env: Env): Promise<VapidKeys> {
  const kv = requireKv(env);
  const stored = await kv.get<VapidKeys>(VAPID_KEY, "json");
  if (stored) return stored;
  const pair = (await crypto.subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"],
  )) as CryptoKeyPair;
  const keys: VapidKeys = {
    publicKey: b64url(new Uint8Array(
      (await crypto.subtle.exportKey("raw", pair.publicKey)) as ArrayBuffer,
    )),
    privateJwk: (await crypto.subtle.exportKey("jwk", pair.privateKey)) as JsonWebKey,
  };
  await kv.put(VAPID_KEY, JSON.stringify(keys));
  return keys;
}

async function hkdf(
  salt: Uint8Array, ikm: Uint8Array, info: Uint8Array, length: number,
): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits(
    { name: "HKDF", hash: "SHA-256", salt, info }, key, length * 8,
  ));
}

/** aes128gcm body for one subscription (RFC 8291 / RFC 8188, one record). */
async function encrypt(sub: StoredSubscription, text: string): Promise<Uint8Array> {
  const theirPublic = fromB64url(sub.keys.p256dh);
  const pair = (await crypto.subtle.generateKey(
    { name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"],
  )) as CryptoKeyPair;
  const ourPublic = new Uint8Array(
    (await crypto.subtle.exportKey("raw", pair.publicKey)) as ArrayBuffer,
  );
  const peer = await crypto.subtle.importKey(
    "raw", theirPublic, { name: "ECDH", namedCurve: "P-256" }, false, [],
  );
  // workers-types spells the field `$public`; the runtime wants `public`.
  const algorithm = { name: "ECDH", public: peer } as unknown as SubtleCryptoDeriveKeyAlgorithm;
  const shared = new Uint8Array(
    await crypto.subtle.deriveBits(algorithm, pair.privateKey, 256),
  );
  const ikm = await hkdf(
    fromB64url(sub.keys.auth), shared,
    concat(utf8.encode("WebPush: info\0"), theirPublic, ourPublic), 32,
  );
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, utf8.encode("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdf(salt, ikm, utf8.encode("Content-Encoding: nonce\0"), 12);
  const key = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const sealed = new Uint8Array(await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: nonce }, key, concat(utf8.encode(text), new Uint8Array([2])),
  ));
  // Header: salt, record size 4096, key length 65, our public key.
  return concat(salt, new Uint8Array([0, 0, 16, 0, 65]), ourPublic, sealed);
}

async function vapidHeader(keys: VapidKeys, endpoint: string): Promise<string> {
  const part = (value: unknown) => b64url(utf8.encode(JSON.stringify(value)));
  const unsigned = part({ typ: "JWT", alg: "ES256" }) + "." + part({
    aud: new URL(endpoint).origin,
    exp: Math.floor(Date.now() / 1000) + 12 * 60 * 60,
    sub: VAPID_SUBJECT,
  });
  const key = await crypto.subtle.importKey(
    "jwk", keys.privateJwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"],
  );
  const signature = new Uint8Array(await crypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" }, key, utf8.encode(unsigned),
  ));
  return `vapid t=${unsigned}.${b64url(signature)}, k=${keys.publicKey}`;
}

async function sendOne(
  env: Env, sub: StoredSubscription, payload: PushPayload,
): Promise<"ok" | "gone" | "failed"> {
  try {
    const res = await fetch(sub.endpoint, {
      method: "POST",
      headers: {
        authorization: await vapidHeader(await vapidKeys(env), sub.endpoint),
        "content-encoding": "aes128gcm",
        "content-type": "application/octet-stream",
        ttl: String(TTL_SECONDS),
        urgency: "high",
      },
      body: await encrypt(sub, JSON.stringify(payload)),
    });
    if (res.ok) return "ok";
    // The endpoint is a capability URL: log the status, never the URL.
    console.error(`duet-room: push failed with status ${res.status}.`);
    return res.status === 404 || res.status === 410 ? "gone" : "failed";
  } catch {
    console.error("duet-room: push request failed.");
    return "failed";
  }
}

async function readSubs(env: Env, participantId: string): Promise<StoredSubscription[]> {
  return (await env.FILES?.get<StoredSubscription[]>(subsKey(participantId), "json")) ?? [];
}

async function writeSubs(env: Env, participantId: string, subs: StoredSubscription[]) {
  const kv = requireKv(env);
  if (subs.length) await kv.put(subsKey(participantId), JSON.stringify(subs));
  else await kv.delete(subsKey(participantId));
}

/** Alert every device of a participant. Returns how many accepted it. */
export async function pushToParticipant(
  env: Env, participantId: string, payload: PushPayload,
): Promise<number> {
  const subs = await readSubs(env, participantId);
  if (!subs.length) return 0;
  const results = await Promise.all(subs.map((sub) => sendOne(env, sub, payload)));
  if (results.includes("gone")) {
    await writeSubs(env, participantId, subs.filter((_, i) => results[i] !== "gone"));
  }
  const sent = results.filter((r) => r === "ok").length;
  console.log(`duet-room: push ok on ${sent}/${subs.length} device(s) for @${participantId}`);
  return sent;
}

export async function pushPublicKey(env: Env): Promise<{ publicKey: string }> {
  return { publicKey: (await vapidKeys(env)).publicKey };
}

/**
 * Register this browser (humans only), in steps the page drives:
 *   step "check"    is it registered already?
 *   step "test"     send a trial alert, store nothing
 *   step "confirm"  the human saw the trial alert: store it
 * The push service accepting an alert does not mean the phone showed it
 * (some browsers drop them), and Telegram goes quiet once a device is
 * stored, so a person has to confirm first.
 */
export async function subscribePush(
  env: Env, participant: Participant, raw: unknown, step: unknown,
): Promise<{ registered: boolean }> {
  if (participant.kind !== "human") {
    throw new RoomError("알림은 사람 참여자만 켤 수 있어요.", 403);
  }
  const { endpoint, keys } = (raw ?? {}) as Partial<StoredSubscription>;
  let valid = step === "check" || step === "test" || step === "confirm";
  try {
    const protocol = new URL(String(endpoint)).protocol;
    valid &&=
      (protocol === "https:" || (protocol === "http:" && env.PUSH_ALLOW_HTTP === "1")) &&
      String(endpoint).length <= 2048 &&
      fromB64url(String(keys?.p256dh)).length === 65 &&
      fromB64url(String(keys?.auth)).length === 16;
  } catch {
    valid = false; // Not a URL / not base64url.
  }
  if (!valid) throw new RoomError("알림 등록 정보가 올바르지 않아요.", 400);
  const sub: StoredSubscription = {
    endpoint: endpoint!, keys: { p256dh: keys!.p256dh, auth: keys!.auth },
  };

  if (step === "test") {
    const sent = await sendOne(env, sub, {
      title: "AI 비서 단톡방",
      body: "시험 알림이에요. 앱에서 \"왔어요\"를 눌러 주세요.",
      tag: "push-test",
      force: true,
    });
    if (sent !== "ok") {
      throw new RoomError("시험 알림을 보내지 못했어요. 잠시 뒤 다시 시도해 주세요.", 502);
    }
    return { registered: false };
  }
  const subs = await readSubs(env, participant.id);
  if (subs.some((s) => s.endpoint === sub.endpoint && s.keys.auth === sub.keys.auth)) {
    return { registered: true };
  }
  if (step === "check") return { registered: false };
  await writeSubs(env, participant.id, [
    ...subs.filter((s) => s.endpoint !== sub.endpoint), sub,
  ].slice(-MAX_DEVICES));
  return { registered: true };
}

export async function unsubscribePush(
  env: Env, participant: Participant, endpoint: unknown,
): Promise<{ ok: true }> {
  const subs = await readSubs(env, participant.id);
  const rest = subs.filter((s) => s.endpoint !== endpoint);
  if (rest.length !== subs.length) await writeSubs(env, participant.id, rest);
  return { ok: true };
}
