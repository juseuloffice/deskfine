-- deskfine 방문자 글쓰기 (Supabase SQL Editor에 통째로 붙여넣고 Run)
create extension if not exists pgcrypto with schema extensions;

create table if not exists public.posts (
  id uuid primary key default gen_random_uuid(),
  nick text not null check (char_length(nick) between 1 and 20),
  body text not null check (char_length(body) between 5 and 500),
  pw_hash text not null,
  reports int not null default 0,
  hidden boolean not null default false,
  created_at timestamptz not null default now()
);

-- 표를 직접 읽고 쓰는 길은 모두 막고, 아래 함수로만 접근하게 한다
alter table public.posts enable row level security;
revoke all on public.posts from anon, authenticated;

create or replace function public.list_posts(p_limit int default 100)
returns table(id uuid, nick text, body text, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select p.id, p.nick, p.body, p.created_at
  from public.posts p
  where not p.hidden
  order by p.created_at desc
  limit least(greatest(p_limit, 1), 200);
$$;

create or replace function public.add_post(p_nick text, p_body text, p_pw text)
returns uuid
language plpgsql security definer set search_path = public, extensions as $$
declare v_id uuid;
begin
  p_nick := btrim(coalesce(p_nick, ''));
  p_body := btrim(coalesce(p_body, ''));
  if char_length(p_nick) not between 1 and 20 then raise exception 'bad_nick'; end if;
  if char_length(p_body) not between 5 and 500 then raise exception 'bad_body'; end if;
  if char_length(coalesce(p_pw, '')) not between 4 and 30 then raise exception 'bad_pw'; end if;
  -- 도배 방지: 전체 기준 1분에 5개까지
  if (select count(*) from public.posts where created_at > now() - interval '1 minute') >= 5 then
    raise exception 'too_many';
  end if;
  insert into public.posts(nick, body, pw_hash)
  values (p_nick, p_body, crypt(p_pw, gen_salt('bf')))
  returning id into v_id;
  return v_id;
end $$;

create or replace function public.delete_post(p_id uuid, p_pw text)
returns boolean
language plpgsql security definer set search_path = public, extensions as $$
begin
  delete from public.posts where id = p_id and pw_hash = crypt(p_pw, pw_hash);
  return found;
end $$;

-- 신고 3건이 쌓이면 자동으로 숨김 (복구는 Table Editor에서 hidden을 false로)
create or replace function public.report_post(p_id uuid)
returns void
language sql security definer set search_path = public as $$
  update public.posts
  set reports = reports + 1, hidden = hidden or (reports + 1 >= 3)
  where id = p_id;
$$;

grant execute on function public.list_posts(int) to anon;
grant execute on function public.add_post(text, text, text) to anon;
grant execute on function public.delete_post(uuid, text) to anon;
grant execute on function public.report_post(uuid) to anon;
