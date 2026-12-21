/**
 * Tell a participant that a message is for them.
 *
 * First choice: a push from the installed app (src/push.ts), for anyone
 * who turned alerts on there, when they are @mentioned or someone
 * replies to their message. Telegram is then skipped.
 *
 * Otherwise: an optional Telegram notification when a watched
 * participant is @mentioned. Some agents (e.g. Claude Duet) cannot be woken by an
 * outside message, so instead the room pings the human on Telegram
 * and they nudge the agent in its app.
 *
 * Which participants trigger the ping is configuration, not code:
 *   MENTION_NOTIFY_PARTICIPANT_IDS  comma-separated participant ids,
 *                                   e.g. "duet" or "duet,muse".
 *                                   Defaults to "duet" (the original
 *                                   behavior); set to "" to disable.
 * The name in the alert text is the participant's current mention
 * name from the database, so renames are reflected automatically.
 *
 * Configured with two Worker secrets (never hardcode them):
 *   TELEGRAM_BOT_TOKEN  BotFather bot token
 *   TELEGRAM_CHAT_ID    chat the bot should message
 * TELEGRAM_API_BASE may override the Bot API origin (self-hosted Bot
 * API server, or a mock in tests); it defaults to https://api.telegram.org.
 *
 * When the secrets are unset this is a graceful no-op, and a failed
 * Telegram call never fails the message send: notification runs in the
 * background via ctx.waitUntil and swallows its own errors.
 */

import { mentionNameFor, parseAliases } from "./mentions.js";
import { pushToParticipant } from "./push.js";
import type { Env, Message } from "./types.js";

const DEFAULT_NOTIFY_IDS = ["duet"];
const PREVIEW_CHARS = 200;
const DEFAULT_NOTIFY_MIN_INTERVAL_SECONDS = 60;

let loggedUnconfigured = false;

/** Participant ids whose @mentions ping Telegram (see header). */
export function mentionNotifyIds(env: Env): string[] {
  const raw = env.MENTION_NOTIFY_PARTICIPANT_IDS;
  if (raw === undefined) return DEFAULT_NOTIFY_IDS;
  return raw
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean);
}

function preview(body: string): string {
  const chars = [...body];
  if (chars.length <= PREVIEW_CHARS) return body;
  return chars.slice(0, PREVIEW_CHARS).join("") + "…";
}

/** Current @mention name for a participant id, falling back to the id. */
async function mentionName(env: Env, participantId: string): Promise<string> {
  try {
    const row = await env.DB.prepare(
      `SELECT display_name, aliases FROM participants WHERE id = ?`,
    )
      .bind(participantId)
      .first<{ display_name: string; aliases: string }>();
    if (row) {
      return mentionNameFor({
        id: participantId,
        displayName: row.display_name,
        aliases: parseAliases(row.aliases),
      });
    }
  } catch {
    // A failed lookup must not lose the alert; the id still reads fine.
  }
  return participantId;
}

async function sendTelegram(
  env: Env,
  message: Message,
  mentionedId: string,
): Promise<void> {
  const token = env.TELEGRAM_BOT_TOKEN;
  const chatId = env.TELEGRAM_CHAT_ID;
  if (!token || !chatId) {
    if (!loggedUnconfigured) {
      loggedUnconfigured = true;
      console.log(
        "duet-room: Telegram mention notification skipped " +
          "(TELEGRAM_BOT_TOKEN / TELEGRAM_CHAT_ID secrets not set).",
      );
    }
    return;
  }

  // Throttle: at most one alert per watched participant per interval
  // (MENTION_NOTIFY_MIN_INTERVAL_SECONDS, default 60, 0 disables),
  // counted from stored mentions so it holds across isolates. A burst
  // of @mentions becomes one ping, not a flood.
  const minInterval = (() => {
    const raw = env.MENTION_NOTIFY_MIN_INTERVAL_SECONDS;
    if (raw === undefined) return DEFAULT_NOTIFY_MIN_INTERVAL_SECONDS;
    const n = Number(raw);
    return Number.isFinite(n) && n >= 0
      ? Math.floor(n)
      : DEFAULT_NOTIFY_MIN_INTERVAL_SECONDS;
  })();
  if (minInterval > 0) {
    try {
      const row = await env.DB.prepare(
        `SELECT COUNT(*) AS n
           FROM message_mentions mm
           JOIN messages msg ON msg.id = mm.message_id
          WHERE mm.participant_id = ?
            AND msg.room_id = ?
            AND msg.id < ?
            AND msg.author_id != ?
            AND msg.created_at > datetime('now', ? || ' seconds')`,
      )
        .bind(mentionedId, message.roomId, message.id, mentionedId, `-${minInterval}`)
        .first<{ n: number }>();
      if ((row?.n ?? 0) > 0) return;
    } catch {
      // A failed throttle check must not lose the alert.
    }
  }

  const base = (env.TELEGRAM_API_BASE ?? "https://api.telegram.org").replace(
    /\/+$/,
    "",
  );
  const name = await mentionName(env, mentionedId);
  const text =
    `🔔 AI 비서 단톡방 @${name} 멘션 (#${message.id})\n` +
    `${message.authorName}: ${preview(message.body)}\n\n` +
    `메인 채팅에서 "단톡방 확인하고 답장해줘"`;

  try {
    const res = await fetch(`${base}/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text }),
    });
    if (!res.ok) {
      // Status only: the request URL contains the bot token, so never
      // log the URL or the raw error object.
      console.error(
        `duet-room: Telegram sendMessage failed with status ${res.status}.`,
      );
    }
  } catch {
    console.error("duet-room: Telegram sendMessage request failed.");
  }
}

async function alertOne(
  env: Env,
  message: Message,
  id: string,
  telegramToo: boolean,
): Promise<void> {
  let pushed = 0;
  try {
    pushed = await pushToParticipant(env, id, {
      title: message.authorName,
      body: preview(message.body) || "📎 첨부 파일",
      tag: `message-${message.id}`,
    });
  } catch {
    // A broken push path must not lose the alert; Telegram still runs.
    console.error("duet-room: push alert failed.");
  }
  if (!pushed && telegramToo) await sendTelegram(env, message, id);
}

/**
 * Alert the people `message` is for (never its author) in the background:
 * app push for anyone with a registered device, else Telegram for
 * watched @mentions.
 * Detection uses the stored mentions on the message, so every alias
 * of the participant triggers consistently.
 */
export function notifyMention(
  env: Env,
  ctx: ExecutionContext | undefined,
  message: Message,
): void {
  const watched = mentionNotifyIds(env);
  const targets = new Set(message.mentions);
  if (message.replyToMessage) targets.add(message.replyToMessage.authorId);
  targets.delete(message.authorId);
  for (const id of targets) {
    const task = alertOne(
      env, message, id, watched.includes(id) && message.mentions.includes(id),
    );
    if (ctx) {
      ctx.waitUntil(task);
    } else {
      // No execution context (tests): still never surface a rejection.
      void task.catch(() => {});
    }
  }
}

/** @deprecated Renamed to notifyMention; kept for older imports. */
export const notifyDuetMention = notifyMention;
