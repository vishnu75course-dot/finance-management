-- FinFlow AI Supabase PostgreSQL Schema

create extension if not exists "pgcrypto";

-- 1. Users profile table (linked to Supabase Auth users.id)
create table if not exists public.users (
  id uuid primary key,
  name text not null,
  email text unique not null,
  password text default 'managed_by_supabase_auth',
  monthly_income numeric default 0,
  currency text default '₹',
  created_at timestamptz default now()
);

-- 2. Transactions table
create table if not exists public.transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  title text not null,
  amount numeric not null,
  type text not null check (type in ('income', 'expense')),
  category text not null,
  date text not null,
  created_at timestamptz default now()
);

create index if not exists idx_transactions_user_id on public.transactions(user_id);
create index if not exists idx_transactions_date on public.transactions(date);

-- 3. Budgets table
create table if not exists public.budgets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  category text not null,
  limit_amount numeric not null default 0,
  created_at timestamptz default now(),
  unique(user_id, category)
);

create index if not exists idx_budgets_user_id on public.budgets(user_id);

-- 4. Goals table
create table if not exists public.goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  title text not null,
  target numeric not null,
  current numeric not null default 0,
  created_at timestamptz default now()
);

create index if not exists idx_goals_user_id on public.goals(user_id);

-- 5. Reminders table
create table if not exists public.reminders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  title text not null,
  amount numeric not null default 0,
  category text not null default 'Others',
  due_date text,
  status text not null default 'pending',
  created_at timestamptz default now()
);

create index if not exists idx_reminders_user_id on public.reminders(user_id);

-- 6. Insights table
create table if not exists public.insights (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  type text not null,
  message text not null,
  category text,
  created_at timestamptz default now()
);

create index if not exists idx_insights_user_id on public.insights(user_id);

-- Grant table permissions to Supabase roles
grant usage on schema public to anon, authenticated, service_role;
grant all privileges on all tables in schema public to service_role;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to anon, authenticated, service_role;
