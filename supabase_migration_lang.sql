-- deskfine 영문 방문자 글쓰기용 업데이트 (Supabase SQL Editor에 통째로 붙여넣고 Run)
-- 먼저 supabase_setup.sql 을 실행한 상태여야 해요. 한국어 글은 그대로 'ko'로 남아요.
alter table public.posts add column if not exists lang text not null default 'ko'
  check (lang in ('ko','en'));

drop function if exists public.list_posts(int);
drop function if exists public.add_post(text, text, text);

create or replace function public.list_posts(p_limit int default 100, p_lang text default 'ko')
returns table(id uuid, nick text, body text, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select p.id, p.nick, p.body, p.created_at
  from public.posts p
  where not p.hidden and p.lang = case when p_lang = 'en' then 'en' else 'ko' end
  order by p.created_at desc
  limit least(greatest(p_limit, 1), 200);
$$;

create or replace function public.add_post(p_nick text, p_body text, p_pw text, p_lang text default 'ko')
returns uuid
language plpgsql security definer set search_path = public, extensions as $$
declare v_id uuid;
begin
  p_nick := btrim(coalesce(p_nick, ''));
  p_body := btrim(coalesce(p_body, ''));
  if char_length(p_nick) not between 1 and 20 then raise exception 'bad_nick'; end if;
  if char_length(p_body) not between 5 and 500 then raise exception 'bad_body'; end if;
  if char_length(coalesce(p_pw, '')) not between 4 and 30 then raise exception 'bad_pw'; end if;
  if (select count(*) from public.posts where created_at > now() - interval '1 minute') >= 5 then
    raise exception 'too_many';
  end if;
  insert into public.posts(nick, body, pw_hash, lang)
  values (p_nick, p_body, crypt(p_pw, gen_salt('bf')), case when p_lang = 'en' then 'en' else 'ko' end)
  returning id into v_id;
  return v_id;
end $$;

grant execute on function public.list_posts(int, text) to anon;
grant execute on function public.add_post(text, text, text, text) to anon;
