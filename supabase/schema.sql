-- ClipForge — schéma Supabase pour les comptes et la connexion des réseaux.
-- À coller dans Supabase → SQL Editor → New query → Run.
-- Toutes les lignes sont protégées par RLS : un utilisateur ne voit et ne
-- modifie que ses propres connexions.

create table if not exists public.social_connections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  platform text not null,
  name text not null default '',
  username text,
  external_id text,
  status text not null default 'detected',
  fields jsonb not null default '{}'::jsonb,
  missing jsonb not null default '[]'::jsonb,
  source text not null default 'extension',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, platform)
);

create index if not exists social_connections_user_idx on public.social_connections (user_id);

alter table public.social_connections enable row level security;

drop policy if exists "social_connections_select_own" on public.social_connections;
create policy "social_connections_select_own"
  on public.social_connections for select
  using (auth.uid() = user_id);

drop policy if exists "social_connections_insert_own" on public.social_connections;
create policy "social_connections_insert_own"
  on public.social_connections for insert
  with check (auth.uid() = user_id);

drop policy if exists "social_connections_update_own" on public.social_connections;
create policy "social_connections_update_own"
  on public.social_connections for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "social_connections_delete_own" on public.social_connections;
create policy "social_connections_delete_own"
  on public.social_connections for delete
  using (auth.uid() = user_id);

-- Met à jour updated_at automatiquement (facultatif mais pratique).
create or replace function public.set_social_connections_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists social_connections_touch on public.social_connections;
create trigger social_connections_touch
  before update on public.social_connections
  for each row execute function public.set_social_connections_updated_at();
