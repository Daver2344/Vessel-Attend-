-- Run in Supabase SQL Editor after 20261222_concurrent_attendance.sql.
-- Temporary attendance sessions are rolled back. Existing member data is untouched.
begin;

do $$
declare
  sid text := 'codex-test-session-' || gen_random_uuid()::text;
  david text;
  esther text;
  pagination_marker text := 'Temporary pagination test ' || gen_random_uuid()::text;
  result jsonb;
  rows_present integer;
  page_one integer;
  page_two integer;
  i integer;
begin
  -- Use existing member IDs, so this test works with institution-specific
  -- required fields such as matric_number and does not insert/update members.
  select id into david from public.members order by id limit 1;
  select id into esther from public.members where id <> david order by id limit 1;
  if david is null or esther is null then
    raise exception 'At least two existing members are needed to run the attendance test';
  end if;

  insert into public.attendance_sessions (id, category, session_date, description)
  values (sid, 'other', current_date, 'Temporary concurrency test');

  -- Independent marks both succeed in one session.
  result := public.set_attendance_record_status(sid, david, 'present', 0);
  if (result->>'conflict')::boolean or (result->>'version')::integer <> 1 then
    raise exception 'First independent attendance mark did not save';
  end if;
  result := public.set_attendance_record_status(sid, esther, 'present', 0);
  if (result->>'conflict')::boolean or (result->>'version')::integer <> 1 then
    raise exception 'Second independent attendance mark did not save';
  end if;
  select count(*) into rows_present
  from public.attendance_records where session_id = sid;
  if rows_present <> 2 then
    raise exception 'Different member marks overwrote each other';
  end if;

  -- A newer save wins; a stale edit is reported as a conflict.
  result := public.set_attendance_record_status(sid, david, 'absent', 1);
  if (result->>'conflict')::boolean or (result->>'version')::integer <> 2 then
    raise exception 'Newer attendance edit did not save';
  end if;
  result := public.set_attendance_record_status(sid, david, 'excused', 1);
  if not (result->>'conflict')::boolean
    or result->>'status' <> 'absent'
    or (result->>'version')::integer <> 2 then
    raise exception 'Stale attendance edit was not safely rejected';
  end if;

  -- Clearing a mark keeps a versioned tombstone for stale offline edits.
  result := public.set_attendance_record_status(sid, david, null, 2);
  if (result->>'conflict')::boolean or (result->>'version')::integer <> 3 then
    raise exception 'Attendance unmark did not preserve its version';
  end if;
  result := public.set_attendance_record_status(sid, david, 'present', 2);
  if not (result->>'conflict')::boolean or (result->>'version')::integer <> 3 then
    raise exception 'Stale offline mark was not detected after unmarking';
  end if;

  -- The distributed login limiter blocks after eight failed attempts.
  perform public.app_access_rate_limit(repeat('a', 64), 'success');
  for i in 1..7 loop
    result := public.app_access_rate_limit(repeat('a', 64), 'failure');
    if not (result->>'allowed')::boolean then
      raise exception 'Login throttled too early';
    end if;
  end loop;
  result := public.app_access_rate_limit(repeat('a', 64), 'failure');
  if (result->>'allowed')::boolean then
    raise exception 'Login limiter did not apply its lock';
  end if;
  result := public.app_access_rate_limit(repeat('a', 64), 'check');
  if (result->>'allowed')::boolean then
    raise exception 'Locked login was allowed';
  end if;

  -- Create 1,105 temporary sessions to check paging beyond the row limit.
  for i in 1..1105 loop
    insert into public.attendance_sessions (id, category, session_date, description)
    values (
      'codex-page-' || gen_random_uuid()::text,
      'other',
      current_date,
      pagination_marker
    );
  end loop;

  select count(*) into page_one from (
    select id from public.attendance_sessions
    where description = pagination_marker
    order by session_date desc, created_at desc
    limit 1000
  ) as first_page;
  select count(*) into page_two from (
    select id from public.attendance_sessions
    where description = pagination_marker
    order by session_date desc, created_at desc
    limit 200 offset 1000
  ) as second_page;
  if page_one <> 1000 or page_two <> 105 then
    raise exception 'Pagination failed to retrieve all 1105 temporary sessions';
  end if;
end $$;

rollback;
