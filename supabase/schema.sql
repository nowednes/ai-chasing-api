-- =====================================================================
-- AI 추격전 랭킹 DB (Supabase SQL Editor에 그대로 붙여넣고 Run)
-- =====================================================================
create extension if not exists pgcrypto;

-- 플레이 세션: 게임 시작 시 서버 시각으로 기록 → 생존 시간 조작 방지
create table if not exists public.runs (
  id          uuid primary key default gen_random_uuid(),
  started_at  timestamptz not null default now(),
  used        boolean not null default false
);

-- 랭킹 기록
create table if not exists public.scores (
  id                uuid primary key default gen_random_uuid(),              -- 고유 기록 ID
  name              text not null check (char_length(btrim(name)) between 1 and 12), -- 사용자 이름
  survival_seconds  integer not null check (survival_seconds between 0 and 7200),     -- 생존 시간(초)
  created_at        timestamptz not null default now(),                      -- 기록 생성 시간
  run_id            uuid unique references public.runs(id) on delete set null
);
create index if not exists scores_rank_idx on public.scores (survival_seconds desc, created_at asc);

-- RLS 켜고 정책은 만들지 않음 = 브라우저(anon 키)로는 읽기/쓰기 모두 불가.
-- 모든 접근은 서버(API)의 service_role 키로만 이루어집니다.
alter table public.runs   enable row level security;
alter table public.scores enable row level security;

-- 게임 시작: 세션 생성
create or replace function public.start_run()
returns uuid
language sql
security definer
set search_path = public
as $$
  insert into runs default values returning id;
$$;

-- 기록 등록: 이름·시간 검증 + 세션 1회 사용 + 실제 경과 시간보다 긴 기록 거부
create or replace function public.submit_score(p_run uuid, p_name text, p_seconds integer)
returns table (id uuid, rank bigint)
language plpgsql
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  v_name    text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
  v_started timestamptz;
  v_id      uuid;
begin
  if char_length(v_name) < 1 or char_length(v_name) > 12
     or v_name !~ '^[가-힣ㄱ-ㅎㅏ-ㅣA-Za-z0-9 _.-]+$' then
    raise exception 'NAME_INVALID';
  end if;
  if p_seconds is null or p_seconds < 0 or p_seconds > 7200 then
    raise exception 'TIME_INVALID';
  end if;

  update runs r set used = true
   where r.id = p_run and r.used = false and r.started_at > now() - interval '3 hours'
  returning r.started_at into v_started;
  if not found then
    raise exception 'RUN_INVALID';
  end if;

  -- 서버가 본 실제 경과 시간 + 3초(네트워크 여유)보다 긴 기록은 거부
  if p_seconds > extract(epoch from (now() - v_started)) + 3 then
    raise exception 'TIME_INVALID';
  end if;

  insert into scores (name, survival_seconds, run_id)
  values (v_name, p_seconds, p_run)
  returning scores.id into v_id;

  return query
    select v_id, (select count(*) from scores s where s.survival_seconds > p_seconds) + 1;
end;
$$;

-- 함수는 서버(service_role)만 실행 가능
revoke all on function public.start_run() from public, anon, authenticated;
revoke all on function public.submit_score(uuid, text, integer) from public, anon, authenticated;
grant execute on function public.start_run() to service_role;
grant execute on function public.submit_score(uuid, text, integer) to service_role;

-- (선택) 오래된 미사용 세션 정리: Supabase > Database > Cron 에서 하루 1번 실행
-- delete from public.runs where used = false and started_at < now() - interval '1 day';
