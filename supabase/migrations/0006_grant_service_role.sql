-- #28 Newer Supabase projects don't grant new tables to the API roles automatically, so the app's
-- secret key (the service_role) got "permission denied" (42501) in the patterns-demo project.
-- Grant only service_role: the browser's publishable key (anon, authenticated) still gets nothing,
-- and RLS stays on with no policies. Safe to run on a project that already has these grants.
grant select, insert, update, delete on table public.entries, public.nights, public.oura_connection to service_role;
grant usage, select on all sequences in schema public to service_role;
