-- Vessels Attend Supabase PostgreSQL Schema
-- Run this SQL in your Supabase project's SQL Editor before starting the app.
-- All database reads and writes are performed server-side via SUPABASE_SERVICE_ROLE_KEY.

create table if not exists public.chapel_settings (
  id text primary key default 'default',
  chapel_name text not null default 'Chapel',
  app_name text not null default 'Morning Flame',
  logo_url text not null default '',
  theme text not null default 'light' check (theme in ('light', 'dark')),
  date_format text not null default 'DD/MM/YYYY',
  semester_number text not null default '1' check (semester_number in ('1', '2')),
  semester_name text not null default 'Harmattan Semester',
  academic_session text not null default '2025/2026',
  updated_at timestamptz not null default now()
);

alter table public.chapel_settings
  add column if not exists semester_number text not null default '1' check (semester_number in ('1', '2')),
  add column if not exists semester_name text not null default 'Harmattan Semester',
  add column if not exists academic_session text not null default '2025/2026';

create table if not exists public.members (
  id text primary key,
  full_name text not null check (char_length(trim(full_name)) > 0),
  academic_level text not null default '' check (academic_level in ('', '100', '200', '300', '400', '500', '600')),
  gender text not null default 'male' check (gender in ('male', 'female')),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.members
  add column if not exists gender text not null default 'male' check (gender in ('male', 'female'));

create index if not exists idx_members_full_name
  on public.members (lower(full_name));

create index if not exists idx_members_gender
  on public.members (gender);

create table if not exists public.attendance_sessions (
  id text primary key,
  category text not null check (category in ('morning_devotion', 'chapel_service', 'other')),
  panel text not null default 'male' check (panel in ('male', 'female')),
  session_date date not null,
  description text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.attendance_sessions
  add column if not exists panel text not null default 'male' check (panel in ('male', 'female'));

create index if not exists idx_attendance_sessions_date
  on public.attendance_sessions (session_date desc, created_at desc);

create index if not exists idx_attendance_sessions_category
  on public.attendance_sessions (category);

create index if not exists idx_attendance_sessions_panel
  on public.attendance_sessions (panel);

create table if not exists public.attendance_records (
  id text primary key,
  session_id text not null references public.attendance_sessions(id) on delete cascade,
  member_id text not null references public.members(id) on delete cascade,
  status text not null check (status in ('present', 'absent', 'excused')),
  marked_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint attendance_records_session_member_unique unique (session_id, member_id)
);

create index if not exists idx_attendance_records_session_id
  on public.attendance_records (session_id);

create index if not exists idx_attendance_records_member_id
  on public.attendance_records (member_id);

-- Seed default settings row if absent
insert into public.chapel_settings (id, chapel_name, app_name, logo_url, theme, date_format)
values ('default', 'Chapel', 'Vessels Attend', '', 'light', 'YYYY-MM-DD')
on conflict (id) do nothing;

-- Enable Row Level Security and deny direct client-side table access.
-- Server routes authenticate with SUPABASE_SERVICE_ROLE_KEY which bypasses RLS safely on the backend.
alter table public.chapel_settings enable row level security;
alter table public.members enable row level security;
alter table public.attendance_sessions enable row level security;
alter table public.attendance_records enable row level security;

revoke all on public.chapel_settings from anon, authenticated;
revoke all on public.members from anon, authenticated;
revoke all on public.attendance_sessions from anon, authenticated;
revoke all on public.attendance_records from anon, authenticated;

grant usage on schema public to service_role;
grant all privileges on table
  public.chapel_settings,
  public.members,
  public.attendance_sessions,
  public.attendance_records
to service_role;

drop policy if exists "Deny direct access to chapel_settings" on public.chapel_settings;
create policy "Deny direct access to chapel_settings"
  on public.chapel_settings
  for all
  to anon, authenticated
  using (false)
  with check (false);

drop policy if exists "Deny direct access to members" on public.members;
create policy "Deny direct access to members"
  on public.members
  for all
  to anon, authenticated
  using (false)
  with check (false);

drop policy if exists "Deny direct access to attendance_sessions" on public.attendance_sessions;
create policy "Deny direct access to attendance_sessions"
  on public.attendance_sessions
  for all
  to anon, authenticated
  using (false)
  with check (false);

drop policy if exists "Deny direct access to attendance_records" on public.attendance_records;
create policy "Deny direct access to attendance_records"
  on public.attendance_records
  for all
  to anon, authenticated
  using (false)
  with check (false);
