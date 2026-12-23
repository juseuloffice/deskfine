-- deskfine 닉네임 순위표 (Supabase SQL Editor에 통째로 붙여넣고 Run)
-- 표 4개(scores, rounds, score_reports, lb_banned)와 함수 8개(공개 RPC 5개 + 내부 도우미 2개 + 닉네임 검사 1개)를 만듭니다.
-- 표는 직접 읽고 쓰는 길을 모두 막고, 아래 함수로만 접근하게 합니다. service_role 키는 사이트에 넣지 않습니다.
-- 닉네임 금칙어(lb_banned) 초기 목록은 공개 저장소에 넣지 않고, 운영자가 SQL Editor에서 따로 넣습니다.

-- ---------------------------------------------------------------- 표
create table if not exists public.rounds (
  id uuid primary key default gen_random_uuid(),
  game text not null check (game in ('desk','match','escape','penguin')),
  client_id uuid not null,
  started_at timestamptz not null default now(),
  used_at timestamptz
);

create table if not exists public.scores (
  id uuid primary key default gen_random_uuid(),
  game text not null check (game in ('desk','match','escape','penguin')),
  period_key text not null check (period_key ~ '^[0-9]{4}-([0-9]{2}-[0-9]{2}|W[0-9]{2})$'),
  client_id uuid not null,
  nick text not null check (char_length(nick) between 1 and 12),
  score int not null default 0,
  ms int not null default 0,
  hints int not null default 0,
  lang text not null default 'ko' check (lang in ('ko','en','ja')),
  reports int not null default 0,
  hidden boolean not null default false,
  round_id uuid unique references public.rounds(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (game, period_key, client_id)
);

create table if not exists public.score_reports (
  score_id uuid not null references public.scores(id) on delete cascade,
  client_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (score_id, client_id)
);

create table if not exists public.lb_banned (
  word text primary key
);

-- 정렬용 부분 인덱스 (숨김 아닌 기록만)
create index if not exists scores_desk_rank_idx on public.scores (game, period_key, ms, hints, created_at) where not hidden;
create index if not exists scores_match_rank_idx on public.scores (game, period_key, score desc, ms, created_at) where not hidden;
create index if not exists scores_client_idx on public.scores (client_id, game, period_key);
create index if not exists rounds_client_started_idx on public.rounds (client_id, game, started_at desc);
create index if not exists rounds_used_idx on public.rounds (used_at);

-- 표를 직접 읽고 쓰는 길은 모두 막고, 정책(policy)은 만들지 않는다 (정책이 없으면 anon은 표에 아무것도 못 함)
alter table public.scores enable row level security;
alter table public.rounds enable row level security;
alter table public.score_reports enable row level security;
alter table public.lb_banned enable row level security;
revoke all on public.scores, public.rounds, public.score_reports, public.lb_banned from public, anon, authenticated;

-- ---------------------------------------------------------------- 내부 도우미 (anon 실행 권한 없음)
-- 기간 키: 서버가 round.started_at(KST)으로 계산합니다.
-- 00:00~00:10 KST에 시작한 판은 10분 유예로 직전 기간(어제 / 지난주)에 들어갑니다.
-- 자리 맞추기(desk)는 일간 YYYY-MM-DD, 짝맞추기(match) 등 주간 게임은 주간 YYYY-Www (ISO 주).
create or replace function public.lb_period_key(p_game text, p_ts timestamptz)
returns text
language sql stable security definer set search_path = public as $$
  select case when p_game = 'desk'
    then to_char((p_ts at time zone 'Asia/Seoul') - interval '10 minutes', 'YYYY-MM-DD')
    else to_char((p_ts at time zone 'Asia/Seoul') - interval '10 minutes', 'IYYY-"W"IW')
  end;
$$;

-- lb_list · lb_rename에서 허용하는 기간인지: 지금(KST) 기준 현재 기간 또는 직전 기간만.
create or replace function public.lb_period_ok(p_game text, p_period_key text)
returns boolean
language plpgsql stable security definer set search_path = public as $$
declare
  v_today date := (now() at time zone 'Asia/Seoul')::date;
begin
  if p_period_key is null then return false; end if;
  if p_game = 'desk' then
    if p_period_key !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then return false; end if;
    return p_period_key in (to_char(v_today, 'YYYY-MM-DD'), to_char(v_today - 1, 'YYYY-MM-DD'));
  else
    if p_period_key !~ '^[0-9]{4}-W[0-9]{2}$' then return false; end if;
    return p_period_key in (to_char(v_today, 'IYYY-"W"IW'), to_char(v_today - 7, 'IYYY-"W"IW'));
  end if;
end $$;

-- 닉네임 검사: NFKC 정규화 -> 공백 정리 -> 1~12자 -> 허용 문자 -> 숫자만 9자리 이상 -> 사칭 -> 금칙어
-- 통과하면 정리된 닉네임을 돌려주고, 아니면 bad_nick 예외. (어느 단어가 걸렸는지는 알려 주지 않음)
create or replace function public.lb_check_nick(p_nick text)
returns text
language plpgsql stable security definer set search_path = public as $$
declare
  v_nick text;
  v_key text;
  v_digits text;
begin
  v_nick := btrim(regexp_replace(normalize(coalesce(p_nick, ''), NFKC), '\s+', ' ', 'g'));
  if char_length(v_nick) not between 1 and 12 then raise exception 'bad_nick'; end if;

  -- 허용 문자: 한글 완성형, 영문·숫자, 히라가나, 가타카나(중간점 ・ 제외), 한자, 공백, _, -
  if v_nick !~ '^[가-힣A-Za-z0-9ぁ-ゖァ-ヺーヽヾ一-龥々 _-]+$' then raise exception 'bad_nick'; end if;

  -- 숫자만 9자리 이상 거절 (전화번호 방지: 010-1234-5678 같은 꼴도 걸림)
  v_digits := regexp_replace(v_nick, '[^0-9]', '', 'g');
  if char_length(v_digits) >= 9 then raise exception 'bad_nick'; end if;

  -- 띄어쓰기·_·-를 빼고 소문자로: 금칙어·사칭 검사 기준
  v_key := lower(regexp_replace(v_nick, '[\s_-]', '', 'g'));

  -- 운영자 · admin 사칭 금지 (deskfine은 운영자 사칭 꼴일 때만 막고, 'deskfine팬' 같은 이름은 허용)
  if v_key ~ '(운영자|관리자|운영진|운영팀|관리팀|admin|administrator|moderator|staff|official|공식|運営|管理者)' then
    raise exception 'bad_nick';
  end if;
  if v_key = 'deskfine'
     or v_key ~ '^deskfine(팀|운영|관리|공식|고객|본사|대표|help|support|service|team|staff|official)$'
     or v_key ~ 'deskfine(운영자|관리자|admin|official)' then
    raise exception 'bad_nick';
  end if;

  -- 금칙어: lb_banned 단어를 같은 규칙(공백·_·- 제거, 소문자)으로 맞춰 보고 포함되면 거절
  if exists (
    select 1 from public.lb_banned b
    where char_length(lower(regexp_replace(normalize(b.word, NFKC), '[\s_-]', '', 'g'))) > 0
      and strpos(v_key, lower(regexp_replace(normalize(b.word, NFKC), '[\s_-]', '', 'g'))) > 0
  ) then
    raise exception 'bad_nick';
  end if;

  return v_nick;
end $$;

-- ---------------------------------------------------------------- 공개 RPC (anon 실행 허용)
-- 판 시작: round id 반환. 같은 기기 1시간 60판까지.
create or replace function public.lb_start(p_game text, p_client uuid)
returns uuid
language plpgsql volatile security definer set search_path = public as $$
declare
  v_id uuid;
  v_cnt int;
begin
  if p_client is null then raise exception 'bad_request'; end if;
  if p_game is null or p_game not in ('desk','match','escape','penguin') then raise exception 'bad_game'; end if;

  perform pg_advisory_xact_lock(hashtext('lb_start:' || p_client::text));

  select count(*) into v_cnt from public.rounds
   where client_id = p_client and started_at > now() - interval '1 hour';
  if v_cnt >= 60 then raise exception 'too_many'; end if;

  -- 이 기기의 오래된 판 시작 기록 정리 (1일 보관)
  delete from public.rounds where client_id = p_client and started_at < now() - interval '25 hours';

  insert into public.rounds(game, client_id) values (p_game, p_client) returning id into v_id;
  return v_id;
end $$;

-- 기록 등록: period_key는 받지 않고 서버가 round.started_at(KST)으로 계산합니다.
-- 반환: { ok, kept, id, rank, total, score, ms, hints, period_key }
create or replace function public.lb_submit(
  p_round uuid, p_client uuid, p_nick text, p_score int, p_ms int, p_hints int, p_pairs int, p_lang text
)
returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  v_round public.rounds;
  v_existing public.scores;
  v_id uuid;
  v_nick text;
  v_lang text;
  v_score int;
  v_ms int;
  v_hints int;
  v_pairs int;
  v_period text;
  v_elapsed int;
  v_total int;
  v_rank int;
  v_kept boolean := false;
  v_upper int;
  v_t int;
  v_cnt int;
begin
  if p_client is null or p_round is null then raise exception 'bad_request'; end if;
  v_lang := lower(coalesce(p_lang, 'ko'));
  if v_lang not in ('ko','en','ja') then v_lang := 'ko'; end if;

  -- 이 기기의 round만 쓸 수 있음
  select * into v_round from public.rounds where id = p_round and client_id = p_client for update;
  if not found then raise exception 'bad_record'; end if;

  -- 응답이 유실돼 같은 round로 다시 요청한 경우: 이미 저장된 결과를 그대로 돌려줌 (멱등)
  if v_round.used_at is not null then
    select * into v_existing from public.scores where round_id = p_round and client_id = p_client;
    if found then
      select count(*) into v_total from public.scores s
       where s.game = v_existing.game and s.period_key = v_existing.period_key and not s.hidden;
      select r.rnk into v_rank from (
        select s.id, (row_number() over (order by
          case when v_existing.game = 'match' then -s.score else s.ms end,
          case when v_existing.game = 'match' then s.ms else s.hints end,
          s.created_at, s.id))::int as rnk
        from public.scores s
        where s.game = v_existing.game and s.period_key = v_existing.period_key and not s.hidden
      ) r where r.id = v_existing.id;
      return jsonb_build_object('ok', true, 'kept', false, 'duplicate', true, 'id', v_existing.id,
        'rank', v_rank, 'total', v_total, 'score', v_existing.score, 'ms', v_existing.ms,
        'hints', v_existing.hints, 'period_key', v_existing.period_key);
    end if;
    raise exception 'bad_record';
  end if;

  v_score := coalesce(p_score, 0);
  v_ms := coalesce(p_ms, -1);
  v_hints := coalesce(p_hints, 0);
  v_pairs := coalesce(p_pairs, 0);

  -- 게임별 검산 (1차 범위: 자리 맞추기 desk, 짝맞추기 match)
  if v_round.game = 'desk' then
    if v_ms < 10000 or v_ms > 10800000 then raise exception 'bad_record'; end if;   -- 10초 ~ 3시간
    if v_hints < 0 or v_hints > 99 then raise exception 'bad_record'; end if;
    v_score := 0;
  elsif v_round.game = 'match' then
    if v_pairs < 0 or v_pairs > 24 then raise exception 'bad_record'; end if;
    if v_ms < 1000 or v_ms > 90000 or (v_ms % 1000) <> 0 then raise exception 'bad_record'; end if; -- ms = used * 1000
    if v_score < 0 or (v_score % 10) <> 0 then raise exception 'bad_record'; end if;
    if v_score < 100 * v_pairs then raise exception 'bad_record'; end if;
    v_t := v_ms / 1000;
    v_upper := 100 * v_pairs + 15 * v_pairs * (v_pairs - 1)
             + case when v_pairs = 24 then (90 - v_t) * 20 else 0 end;
    if v_score > v_upper then raise exception 'bad_record'; end if;
    v_hints := 0;
  else
    raise exception 'bad_record';
  end if;

  -- 서버가 잰 시간(지금 - round 시작)이 게임이 보낸 시간보다 2초 넘게 짧으면 거절
  v_elapsed := floor(extract(epoch from (now() - v_round.started_at)) * 1000)::int;
  if v_elapsed + 2000 < v_ms then raise exception 'bad_record'; end if;

  -- 닉네임 검사 (NFKC, 1~12자, 금칙어, 사칭 금지)
  v_nick := public.lb_check_nick(p_nick);

  -- 레이트 리밋: 전역 1분 60회, 같은 기기 10초 1회 (잠금 안에서 세어 동시 요청이 새지 않게)
  perform pg_advisory_xact_lock(hashtext('lb_submit'));
  select count(*) into v_cnt from public.rounds where used_at > now() - interval '1 minute';
  if v_cnt >= 60 then raise exception 'too_many'; end if;
  select count(*) into v_cnt from public.rounds where client_id = p_client and used_at > now() - interval '10 seconds';
  if v_cnt >= 1 then raise exception 'too_fast'; end if;

  -- 기간은 서버가 round.started_at(KST)으로 계산 (00:00~00:10은 유예로 직전 기간)
  v_period := public.lb_period_key(v_round.game, v_round.started_at);

  select * into v_existing from public.scores
   where game = v_round.game and period_key = v_period and client_id = p_client
   for update;

  if found then
    if v_round.game = 'desk' then
      -- 자리 맞추기: 그날 첫 기록 하나만. 숨김 기록은 lb_rename으로 닉네임만 바꿈
      raise exception 'already';
    end if;

    if v_existing.hidden then
      -- 신고로 숨겨졌던 본인 기록: 새 기록이 더 좋을 때만 기록을 바꾸고, 닉네임은 새 닉네임으로, 신고 초기화
      if not (v_score > v_existing.score or (v_score = v_existing.score and v_ms < v_existing.ms)) then
        v_score := v_existing.score;
        v_ms := v_existing.ms;
        v_hints := v_existing.hints;
      end if;
      update public.scores
         set nick = v_nick, score = v_score, ms = v_ms, hints = v_hints, lang = v_lang,
             round_id = p_round, reports = 0, hidden = false, updated_at = now()
       where id = v_existing.id
      returning id into v_id;
      delete from public.score_reports where score_id = v_id;
    elsif v_score > v_existing.score or (v_score = v_existing.score and v_ms < v_existing.ms) then
      -- 이번 주 최고 기록 갱신 (먼저 등록한 순 tie-break용 created_at은 그대로)
      -- 닉네임이 바뀌면 옛 닉네임에 쌓인 신고는 초기화
      if v_nick is distinct from v_existing.nick then
        update public.scores
           set nick = v_nick, score = v_score, ms = v_ms, hints = v_hints, lang = v_lang,
               round_id = p_round, reports = 0, updated_at = now()
         where id = v_existing.id
        returning id into v_id;
        delete from public.score_reports where score_id = v_id;
      else
        update public.scores
           set nick = v_nick, score = v_score, ms = v_ms, hints = v_hints, lang = v_lang,
               round_id = p_round, updated_at = now()
         where id = v_existing.id
        returning id into v_id;
      end if;
    else
      -- 기존 주간 최고 기록이 더 좋으면 그대로 둠
      v_kept := true;
      v_id := v_existing.id;
      v_score := v_existing.score;
      v_ms := v_existing.ms;
      v_hints := v_existing.hints;
    end if;
  else
    insert into public.scores(game, period_key, client_id, nick, score, ms, hints, lang, round_id)
    values (v_round.game, v_period, p_client, v_nick, v_score, v_ms, v_hints, v_lang, p_round)
    returning id into v_id;
  end if;

  update public.rounds set used_at = now() where id = p_round;

  -- 내 순위와 전체 인원 (숨김 아닌 기록만)
  select count(*) into v_total from public.scores s
   where s.game = v_round.game and s.period_key = v_period and not s.hidden;
  select r.rnk into v_rank from (
    select s.id, (row_number() over (order by
      case when v_round.game = 'match' then -s.score else s.ms end,
      case when v_round.game = 'match' then s.ms else s.hints end,
      s.created_at, s.id))::int as rnk
    from public.scores s
    where s.game = v_round.game and s.period_key = v_period and not s.hidden
  ) r where r.id = v_id;

  return jsonb_build_object('ok', true, 'kept', v_kept, 'id', v_id, 'rank', v_rank, 'total', v_total,
    'score', v_score, 'ms', v_ms, 'hints', v_hints, 'period_key', v_period);
end $$;

-- 순위 목록: client_id는 절대 내보내지 않음. 상위 목록 + my_rank, my_row, hidden_mine. limit은 1~50.
create or replace function public.lb_list(p_game text, p_period_key text, p_limit int, p_client uuid)
returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_limit int := least(greatest(coalesce(p_limit, 10), 1), 50);
  v_total int := 0;
  v_rows jsonb := '[]'::jsonb;
  v_my_rank int := null;
  v_my jsonb := null;
  v_hidden_mine boolean := false;
begin
  if p_game is null or p_game not in ('desk','match','escape','penguin') then raise exception 'bad_game'; end if;
  if not public.lb_period_ok(p_game, p_period_key) then raise exception 'bad_period'; end if;

  with vis as (
    select s.id, s.nick, s.score, s.ms, s.hints, s.lang, s.created_at, s.client_id,
           (row_number() over (order by
             case when p_game = 'match' then -s.score else s.ms end,
             case when p_game = 'match' then s.ms else s.hints end,
             s.created_at, s.id))::int as rnk
    from public.scores s
    where s.game = p_game and s.period_key = p_period_key and s.hidden = false
  )
  select
    (select count(*) from vis)::int,
    coalesce((select jsonb_agg(jsonb_build_object(
        'rank', v.rnk, 'id', v.id, 'nick', v.nick, 'score', v.score, 'ms', v.ms,
        'hints', v.hints, 'lang', v.lang, 'created_at', v.created_at,
        'is_me', coalesce(v.client_id = p_client, false)) order by v.rnk)
      from vis v where v.rnk <= v_limit), '[]'::jsonb),
    (select v.rnk from vis v where v.client_id = p_client),
    (select jsonb_build_object(
        'rank', v.rnk, 'id', v.id, 'nick', v.nick, 'score', v.score, 'ms', v.ms,
        'hints', v.hints, 'lang', v.lang, 'created_at', v.created_at, 'is_me', true)
      from vis v where v.client_id = p_client)
  into v_total, v_rows, v_my_rank, v_my;

  if p_client is not null then
    select exists(
      select 1 from public.scores s
      where s.game = p_game and s.period_key = p_period_key and s.client_id = p_client and s.hidden
    ) into v_hidden_mine;
  end if;

  return jsonb_build_object(
    'game', p_game, 'period_key', p_period_key, 'total', v_total,
    'rows', v_rows, 'my_rank', v_my_rank, 'my_row', v_my, 'hidden_mine', v_hidden_mine
  );
end $$;

-- 닉네임 신고: 서로 다른 client_id 3건이면 숨김. 같은 기기 중복은 무시, 자기 기록 신고 차단.
create or replace function public.lb_report(p_score_id uuid, p_client uuid)
returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  v_row public.scores;
  v_inserted int := 0;
  v_count int := 0;
begin
  if p_score_id is null or p_client is null then raise exception 'bad_request'; end if;

  perform pg_advisory_xact_lock(hashtext('lb_report:' || p_score_id::text));
  select * into v_row from public.scores where id = p_score_id for update;
  if not found then raise exception 'not_found'; end if;
  if v_row.client_id = p_client then raise exception 'self'; end if;

  insert into public.score_reports(score_id, client_id) values (p_score_id, p_client)
  on conflict (score_id, client_id) do nothing;
  get diagnostics v_inserted = row_count;

  select count(*) into v_count from public.score_reports where score_id = p_score_id;
  if v_inserted > 0 then
    update public.scores set reports = v_count, hidden = (v_count >= 3) where id = p_score_id;
  end if;

  return jsonb_build_object('ok', true, 'reported', v_inserted > 0, 'hidden', v_row.hidden or v_count >= 3);
end $$;

-- 숨김이 된 본인 기록의 닉네임만 교체해 다시 보이게 함 (reports = 0, hidden = false, 옛 신고 삭제).
-- 숨김 상태인 본인 기록에만, 현재·직전 기간에 한해 동작.
create or replace function public.lb_rename(p_game text, p_period_key text, p_client uuid, p_nick text)
returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  v_row public.scores;
  v_nick text;
  v_total int := 0;
  v_rank int := null;
begin
  if p_client is null then raise exception 'bad_request'; end if;
  if p_game is null or p_game not in ('desk','match') then raise exception 'bad_game'; end if;
  if not public.lb_period_ok(p_game, p_period_key) then raise exception 'bad_period'; end if;

  select * into v_row from public.scores
   where game = p_game and period_key = p_period_key and client_id = p_client
   for update;
  if not found then raise exception 'not_found'; end if;
  if not v_row.hidden then raise exception 'not_hidden'; end if;

  v_nick := public.lb_check_nick(p_nick);

  update public.scores
     set nick = v_nick, reports = 0, hidden = false, updated_at = now()
   where id = v_row.id;
  delete from public.score_reports where score_id = v_row.id;

  select count(*) into v_total from public.scores s
   where s.game = p_game and s.period_key = p_period_key and not s.hidden;
  select r.rnk into v_rank from (
    select s.id, (row_number() over (order by
      case when p_game = 'match' then -s.score else s.ms end,
      case when p_game = 'match' then s.ms else s.hints end,
      s.created_at, s.id))::int as rnk
    from public.scores s
    where s.game = p_game and s.period_key = p_period_key and not s.hidden
  ) r where r.id = v_row.id;

  return jsonb_build_object('ok', true, 'id', v_row.id, 'nick', v_nick, 'rank', v_rank, 'total', v_total,
    'score', v_row.score, 'ms', v_row.ms, 'hints', v_row.hints, 'period_key', p_period_key);
end $$;

-- ---------------------------------------------------------------- 함수 권한: 모두 닫고 공개 RPC 5개만 anon에 허용
revoke all on function public.lb_period_key(text, timestamptz) from public, anon, authenticated;
revoke all on function public.lb_period_ok(text, text) from public, anon, authenticated;
revoke all on function public.lb_check_nick(text) from public, anon, authenticated;
revoke all on function public.lb_start(text, uuid) from public, anon, authenticated;
revoke all on function public.lb_submit(uuid, uuid, text, int, int, int, int, text) from public, anon, authenticated;
revoke all on function public.lb_list(text, text, int, uuid) from public, anon, authenticated;
revoke all on function public.lb_report(uuid, uuid) from public, anon, authenticated;
revoke all on function public.lb_rename(text, text, uuid, text) from public, anon, authenticated;

grant execute on function public.lb_start(text, uuid) to anon;
grant execute on function public.lb_submit(uuid, uuid, text, int, int, int, int, text) to anon;
grant execute on function public.lb_list(text, text, int, uuid) to anon;
grant execute on function public.lb_report(uuid, uuid) to anon;
grant execute on function public.lb_rename(text, text, uuid, text) to anon;

-- ---------------------------------------------------------------- 보관 정리 (월 1회 SQL Editor에서 직접 실행, 여유가 되면 pg_cron으로)
-- delete from public.scores where created_at < now() - interval '60 days';
-- delete from public.rounds where started_at < now() - interval '1 day';
