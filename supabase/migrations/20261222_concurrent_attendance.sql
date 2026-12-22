-- Safe, additive support for concurrent attendance edits.
-- Existing attendance rows are preserved and receive version 1.

alter table public.attendance_records
  add column if not exists version bigint not null default 1;

create table if not exists public.attendance_record_versions (
  session_id text not null references public.attendance_sessions(id) on delete cascade,
  member_id text not null references public.members(id) on delete cascade,
  version bigint not null check (version >= 1),
  status text check (status in ('present', 'absent', 'excused')),
  updated_at timestamptz not null default now(),
  primary key (session_id, member_id)
);

insert into public.attendance_record_versions (session_id, member_id, version, status, updated_at)
select session_id, member_id, version, status, updated_at
from public.attendance_records
on conflict (session_id, member_id) do nothing;

create index if not exists idx_attendance_record_versions_session
  on public.attendance_record_versions (session_id, member_id);

alter table public.attendance_records replica identity full;

alter table public.attendance_record_versions enable row level security;
revoke all on public.attendance_record_versions from anon, authenticated;
grant all privileges on public.attendance_record_versions to service_role;
drop policy if exists "Deny direct access to attendance_record_versions" on public.attendance_record_versions;
create policy "Deny direct access to attendance_record_versions"
  on public.attendance_record_versions for all to anon, authenticated
  using (false) with check (false);

create or replace function public.set_attendance_record_status(
  p_session_id text,
  p_member_id text,
  p_status text,
  p_expected_version bigint
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  current_version bigint := 0;
  current_status text := null;
  next_version bigint;
  current_updated_at timestamptz;
begin
  if p_status is not null and p_status not in ('present', 'absent', 'excused') then
    raise exception 'Invalid attendance status' using errcode = '22023';
  end if;
  if p_expected_version is null or p_expected_version < 0 then
    raise exception 'Invalid expected attendance version' using errcode = '22023';
  end if;

  -- Serialize edits to this member/session pair, including first-time inserts.
  perform pg_advisory_xact_lock(hashtextextended(p_session_id || ':' || p_member_id, 0));

  select version, status, updated_at
    into current_version, current_status, current_updated_at
    from public.attendance_record_versions
    where session_id = p_session_id and member_id = p_member_id;

  if not found then
    current_version := 0;
    current_status := null;
    current_updated_at := null;
  end if;

  if current_version <> p_expected_version then
    return jsonb_build_object(
      'conflict', true,
      'version', current_version,
      'status', current_status,
      'updatedAt', current_updated_at
    );
  end if;

  next_version := current_version + 1;
  if p_status is null then
    delete from public.attendance_records
      where session_id = p_session_id and member_id = p_member_id;
  else
    insert into public.attendance_records (id, session_id, member_id, status, marked_at, updated_at, version)
    values (gen_random_uuid()::text, p_session_id, p_member_id, p_status, now(), now(), next_version)
    on conflict (session_id, member_id) do update
      set status = excluded.status,
          marked_at = excluded.marked_at,
          updated_at = excluded.updated_at,
          version = excluded.version;
  end if;

  insert into public.attendance_record_versions (session_id, member_id, version, status, updated_at)
  values (p_session_id, p_member_id, next_version, p_status, now())
  on conflict (session_id, member_id) do update
    set version = excluded.version, status = excluded.status, updated_at = excluded.updated_at;

  return jsonb_build_object('conflict', false, 'version', next_version, 'status', p_status, 'updatedAt', now());
end;
$$;

revoke all on function public.set_attendance_record_status(text, text, text, bigint) from public, anon, authenticated;
grant execute on function public.set_attendance_record_status(text, text, text, bigint) to service_role;

create table if not exists public.app_access_attempts (
  key_hash text primary key,
  window_started_at timestamptz not null,
  failures integer not null default 0 check (failures >= 0),
  locked_until timestamptz
);
alter table public.app_access_attempts enable row level security;
revoke all on public.app_access_attempts from anon, authenticated;
grant all privileges on public.app_access_attempts to service_role;
drop policy if exists "Deny direct access to app_access_attempts" on public.app_access_attempts;
create policy "Deny direct access to app_access_attempts"
  on public.app_access_attempts for all to anon, authenticated
  using (false) with check (false);

create or replace function public.app_access_rate_limit(p_key_hash text, p_result text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  entry public.app_access_attempts%rowtype;
  next_failures integer;
  next_lock timestamptz;
begin
  if p_result not in ('check', 'failure', 'success') or p_key_hash !~ '^[a-f0-9]{64}$' then
    raise exception 'Invalid login rate limit request' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_key_hash, 1));
  select * into entry from public.app_access_attempts where key_hash = p_key_hash for update;
  if p_result = 'success' then
    delete from public.app_access_attempts where key_hash = p_key_hash;
    return jsonb_build_object('allowed', true, 'retryAfter', 0);
  end if;
  if found and entry.locked_until > now() then
    return jsonb_build_object('allowed', false, 'retryAfter', greatest(1, ceil(extract(epoch from entry.locked_until - now()))::integer));
  end if;
  if p_result = 'check' then
    return jsonb_build_object('allowed', true, 'retryAfter', 0);
  end if;
  if not found or entry.window_started_at < now() - interval '15 minutes' then
    next_failures := 1;
  else
    next_failures := entry.failures + 1;
  end if;
  next_lock := case when next_failures >= 8 then now() + interval '15 minutes' else null end;
  insert into public.app_access_attempts (key_hash, window_started_at, failures, locked_until)
  values (p_key_hash, now(), next_failures, next_lock)
  on conflict (key_hash) do update set
    window_started_at = case when public.app_access_attempts.window_started_at < now() - interval '15 minutes' then now() else public.app_access_attempts.window_started_at end,
    failures = next_failures,
    locked_until = next_lock;
  return jsonb_build_object('allowed', next_failures < 8, 'retryAfter', case when next_lock is null then 0 else 900 end);
end;
$$;
revoke all on function public.app_access_rate_limit(text, text) from public, anon, authenticated;
grant execute on function public.app_access_rate_limit(text, text) to service_role;

-- Supabase Realtime publishes changes only to authenticated subscribers allowed
-- by RLS. The application currently relays changes through its protected API.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
    and not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'attendance_record_versions'
    ) then
    alter publication supabase_realtime add table public.attendance_record_versions;
  end if;
end $$;
