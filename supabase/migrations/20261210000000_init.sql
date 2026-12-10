-- Epic Narrator schema

create table if not exists public.narrations (
  id          uuid primary key default gen_random_uuid(),
  created_at  timestamptz not null default now(),
  prompt      text not null check (char_length(prompt) between 3 and 200),
  title       text not null,
  narration   text not null,
  visual_plan text,
  audio_url   text,
  duration_s  real not null default 15,
  svg         text,
  status      text not null default 'animating'
              check (status in ('animating', 'done', 'failed')),
  claps       int not null default 0
);
create index if not exists narrations_created_at_idx on public.narrations (created_at desc);
create index if not exists narrations_claps_idx on public.narrations (claps desc);

alter table public.narrations enable row level security;
drop policy if exists "anyone can read narrations" on public.narrations;
create policy "anyone can read narrations" on public.narrations for select using (true);
-- No insert/update policies: only the edge function (service role) writes.

-- Rate-limit log, service-role only (RLS on, no policies).
create table if not exists public.request_log (
  id         bigint generated always as identity primary key,
  ip_hash    text not null,
  created_at timestamptz not null default now()
);
create index if not exists request_log_ip_idx on public.request_log (ip_hash, created_at desc);
alter table public.request_log enable row level security;

-- Applause: anyone can clap, nobody can edit anything else.
create or replace function public.clap(narration_id uuid)
returns int
language sql
security definer
set search_path = public
as $$
  update narrations set claps = claps + 1 where id = narration_id returning claps;
$$;
grant execute on function public.clap(uuid) to anon, authenticated;

-- Live wall
alter publication supabase_realtime add table public.narrations;

-- Public bucket for narration audio
insert into storage.buckets (id, name, public)
values ('audio', 'audio', true)
on conflict (id) do nothing;
