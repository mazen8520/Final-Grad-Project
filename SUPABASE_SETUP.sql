-- Run this in your Supabase project's SQL editor.
-- Creates a public.users profile mirror with auto-signup trigger,
-- and ensures scans rows are scoped to the owning user with full RLS.

-- 1. Public users table
create table if not exists public.users (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  created_at timestamptz not null default now()
);

alter table public.users enable row level security;

drop policy if exists "Users can read own profile" on public.users;
create policy "Users can read own profile"
  on public.users for select
  to authenticated
  using (auth.uid() = id);

drop policy if exists "Users can update own profile" on public.users;
create policy "Users can update own profile"
  on public.users for update
  to authenticated
  using (auth.uid() = id);

-- 2. Auto-insert into public.users on signup
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.users (id, email)
  values (new.id, new.email)
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- 3. Backfill missing rows for existing auth users
insert into public.users (id, email)
select u.id, u.email
from auth.users u
left join public.users pu on pu.id = u.id
where pu.id is null;

-- 4. Scans table: enforce ownership + RLS
alter table public.scans alter column user_id set not null;
alter table public.scans enable row level security;

drop policy if exists "Users can view own scans" on public.scans;
create policy "Users can view own scans"
  on public.scans for select to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users can insert own scans" on public.scans;
create policy "Users can insert own scans"
  on public.scans for insert to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users can update own scans" on public.scans;
create policy "Users can update own scans"
  on public.scans for update to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users can delete own scans" on public.scans;
create policy "Users can delete own scans"
  on public.scans for delete to authenticated
  using (auth.uid() = user_id);
