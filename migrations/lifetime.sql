-- Optional derived cache. Apply after supabase.sql. Never updates journals.
begin;
create table if not exists public.lifetime_cache (
 owner uuid primary key references public.journals(owner) on delete cascade default auth.uid(),
 revision integer not null,
 payload jsonb not null check(jsonb_typeof(payload)='object' and octet_length(payload::text)<=2000000)
);
alter table public.lifetime_cache enable row level security;
revoke all on public.lifetime_cache from public,anon,authenticated;
grant select,insert,update on public.lifetime_cache to authenticated;
drop policy if exists own_lifetime_cache on public.lifetime_cache;
create policy own_lifetime_cache on public.lifetime_cache for all to authenticated
using ((select auth.uid())=owner)
with check ((select auth.uid())=owner and exists (
 select 1 from public.journals j where j.owner=lifetime_cache.owner and j.revision=lifetime_cache.revision
));
commit;
