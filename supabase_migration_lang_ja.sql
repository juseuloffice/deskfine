-- deskfine 일본어 방문자 글쓰기용 업데이트 (Supabase SQL Editor에 통째로 붙여넣고 Run)
-- supabase_migration_lang.sql 을 먼저 실행한 상태여야 해요. 기존 한국어·영어 글은 그대로예요.
-- 실행한 뒤 config.js 의 JA_POSTS 를 true 로 바꾸면 일본어판 글쓰기가 열려요.
do $$
declare r record;
begin
  for r in select conname from pg_constraint
           where conrelid = 'public.posts'::regclass and contype = 'c'
             and pg_get_constraintdef(oid) ilike '%lang%'
  loop
    execute format('alter table public.posts drop constraint %I', r.conname);
  end loop;
end $$;
alter table public.posts add constraint posts_lang_check check (lang in ('ko','en','ja'));

create or replace function public.list_posts(p_limit int default 100, p_lang text default 'ko')
returns table(id uuid, nick text, body text, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select p.id, p.nick, p.body, p.created_at
  from public.posts p
  where not p.hidden and p.lang = case when p_lang in ('en','ja') then p_lang else 'ko' end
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
  values (p_nick, p_body, crypt(p_pw, gen_salt('bf')), case when p_lang in ('en','ja') then p_lang else 'ko' end)
  returning id into v_id;
  return v_id;
end $$;

grant execute on function public.list_posts(int, text) to anon;
grant execute on function public.add_post(text, text, text, text) to anon;
