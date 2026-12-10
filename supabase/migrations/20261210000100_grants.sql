-- Newer projects don't auto-grant privileges on new tables.
grant usage on schema public to anon, authenticated, service_role;
grant select on public.narrations to anon, authenticated;
grant all on public.narrations, public.request_log to service_role;
grant usage, select on all sequences in schema public to service_role;
