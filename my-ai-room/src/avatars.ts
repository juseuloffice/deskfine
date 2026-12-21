/**
 * Profile pictures. One small image per participant in the FILES KV
 * (no D1 column); src/avatar-defaults.ts covers anyone without one, and
 * the page draws an initial for the rest. The page shrinks a photo
 * before sending it, so an image fits the JSON body cap.
 */

import { DEFAULT_AVATARS } from "./avatar-defaults.js";
import { RoomError } from "./rooms.js";
import type { Env, Participant } from "./types.js";

const MAX_IMAGE_CHARS = 48 * 1024;
const avatarKey = (participantId: string) => `avatar:${participantId}`;

/** The data URI, if it really is a JPEG/PNG/WebP; null otherwise. */
function checkImage(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const match = raw.match(/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/);
  if (!match) return null;
  let head: string;
  try {
    head = atob(match[2].slice(0, 24));
  } catch {
    return null;
  }
  const magic: Record<string, boolean> = {
    jpeg: head.startsWith("\xff\xd8\xff"),
    png: head.startsWith("\x89PNG\r\n\x1a\n"),
    webp: head.startsWith("RIFF") && head.slice(8, 12) === "WEBP",
  };
  return magic[match[1]] ? raw : null;
}

/** Every current participant's picture, as data URIs keyed by id. */
export async function listAvatars(env: Env): Promise<{ avatars: Record<string, string> }> {
  const { results } = await env.DB.prepare(
    `SELECT id FROM participants WHERE deleted_at IS NULL`,
  ).all<{ id: string }>();
  const avatars: Record<string, string> = {};
  await Promise.all(results.map(async ({ id }) => {
    const image = (await env.FILES?.get(avatarKey(id))) ??
      (Object.hasOwn(DEFAULT_AVATARS, id) ? DEFAULT_AVATARS[id] : null);
    if (image) avatars[id] = image;
  }));
  return { avatars };
}

/** Set a picture (your own, or anyone's as admin). */
export async function setAvatar(
  env: Env, caller: Participant, participantId: string, raw: unknown,
): Promise<{ id: string; image: string }> {
  if (!caller.isAdmin && caller.id !== participantId) {
    throw new RoomError("자기 사진만 바꿀 수 있어요.", 403);
  }
  const exists = await env.DB.prepare(
    `SELECT id FROM participants WHERE id = ? AND deleted_at IS NULL`,
  ).bind(participantId).first();
  if (!exists) throw new RoomError("참여자를 찾을 수 없어요.", 404);
  if (typeof raw === "string" && raw.length > MAX_IMAGE_CHARS) {
    throw new RoomError("사진이 너무 커요.", 413);
  }
  const image = checkImage(raw);
  if (!image) throw new RoomError("사진은 JPG, PNG, WebP만 쓸 수 있어요.", 400);
  if (!env.FILES) throw new RoomError("사진 저장소(KV)가 연결되지 않았어요.", 503);
  await env.FILES.put(avatarKey(participantId), image);
  return { id: participantId, image };
}
