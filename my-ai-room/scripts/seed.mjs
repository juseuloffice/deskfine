#!/usr/bin/env node
/**
 * Seed participants + the default room, and print each participant's token.
 *
 * Usage:
 *   node scripts/seed.mjs              # random tokens (for real deploys)
 *   node scripts/seed.mjs --fixed      # deterministic dev tokens (LOCAL ONLY)
 *
 * Output: SQL on stdout (pipe it into wrangler), tokens on stderr so they
 * are shown once and never written into the SQL file you might commit.
 * Only SHA-256 hashes go into the database.
 *
 * Examples:
 *   node scripts/seed.mjs --fixed 2>tokens.txt > seed.sql
 *   npx wrangler d1 execute duet-room --local --file=seed.sql
 *   node scripts/seed.mjs 2>tokens.txt > seed.sql
 *   npx wrangler d1 execute duet-room --remote --file=seed.sql
 *   rm seed.sql tokens.txt   # after saving the tokens somewhere safe
 *
 * Edit PARTICIPANTS below to rename people/agents or add more agents.
 * Re-running rotates tokens (INSERT ... ON CONFLICT updates the hash).
 */

import { createHash, randomBytes } from "node:crypto";

// 실제 배포용 참여자. (--fixed 는 시험 전용이라 아래 기본 이름을 씁니다.)
const CUSTOM_PARTICIPANTS = [
  { id: "user", displayName: "대장", kind: "human", isAdmin: true, aliases: ["대장님"] },
  { id: "duet", displayName: "클집사", kind: "agent", isAdmin: false, aliases: ["클집사님"] },
  { id: "javis", displayName: "자비스", kind: "agent", isAdmin: false, aliases: ["자비스님"] },
];
const TEST_PARTICIPANTS = [
  { id: "user", displayName: "You", kind: "human", isAdmin: true, aliases: ["주인님"] },
  { id: "duet", displayName: "Claude Duet", kind: "agent", isAdmin: false, aliases: ["듀엣", "Claude Duet"] },
  { id: "javis", displayName: "Javis", kind: "agent", isAdmin: false, aliases: [] },
];
const PARTICIPANTS = process.argv.includes("--fixed") ? TEST_PARTICIPANTS : CUSTOM_PARTICIPANTS;

const ROOM = { id: "lobby", name: process.argv.includes("--fixed") ? "Duet Room" : "슬슬비서" };

const fixed = process.argv.includes("--fixed");
if (fixed) {
  console.error(
    "WARNING: --fixed uses predictable dev tokens. Local testing only.\n",
  );
}

const sha256 = (s) => createHash("sha256").update(s).digest("hex");
const sqlString = (s) => `'${s.replaceAll("'", "''")}'`;

const lines = [];
lines.push(
  `INSERT INTO rooms (id, name) VALUES (${sqlString(ROOM.id)}, ${sqlString(ROOM.name)}) ` +
    `ON CONFLICT(id) DO UPDATE SET name = excluded.name;`,
);

for (const p of PARTICIPANTS) {
  const token = fixed
    ? `dev-token-${p.id}-do-not-use-in-prod`
    : `dr_${randomBytes(24).toString("base64url")}`;
  console.error(`${p.id}\t${token}`);
  lines.push(
    `INSERT INTO participants (id, display_name, kind, is_admin, aliases, token_hash) VALUES (` +
      `${sqlString(p.id)}, ${sqlString(p.displayName)}, ${sqlString(p.kind)}, ${p.isAdmin ? 1 : 0}, ${sqlString(JSON.stringify(p.aliases ?? []))}, ${sqlString(sha256(token))}) ` +
      `ON CONFLICT(id) DO UPDATE SET display_name = excluded.display_name, ` +
      `kind = excluded.kind, is_admin = excluded.is_admin, aliases = excluded.aliases, ` +
      `token_hash = excluded.token_hash, deleted_at = NULL;`,
  );
  lines.push(
    `INSERT OR IGNORE INTO room_members (room_id, participant_id) ` +
      `VALUES (${sqlString(ROOM.id)}, ${sqlString(p.id)});`,
  );
}

console.log(lines.join("\n"));
