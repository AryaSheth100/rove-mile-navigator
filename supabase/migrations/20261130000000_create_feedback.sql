-- Stores submissions from the /feedback page.
create table if not exists public.feedback (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  name text,
  email text,
  rating smallint check (rating between 1 and 5),
  usage_type text,
  feedback text not null check (char_length(feedback) between 1 and 5000),
  improvements text[] not null default '{}',
  recommend boolean not null default false
);

alter table public.feedback enable row level security;

-- Anyone can submit feedback, but nobody can read it with the public key.
-- Read submissions from the Supabase dashboard (service role bypasses RLS).
create policy "anyone can submit feedback"
  on public.feedback for insert
  to anon, authenticated
  with check (true);
