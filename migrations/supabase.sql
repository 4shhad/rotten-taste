-- Run only in the selected Supabase project. No local SQLite data is copied.
begin;
create table if not exists public.journals (
 owner uuid primary key references auth.users(id) on delete cascade default auth.uid(),
 revision integer not null check(revision>0),
 data jsonb not null check(jsonb_typeof(data)='object' and octet_length(data::text)<=12000000)
);
alter table public.journals enable row level security;
revoke all on public.journals from public,anon,authenticated;
grant select,insert(owner,data,revision),update(data,revision) on public.journals to authenticated;
drop policy if exists own_journal on public.journals;
create policy own_journal on public.journals for all to authenticated
 using ((select auth.uid())=owner) with check ((select auth.uid())=owner);
create or replace function public.remove_own_account() returns void
 language sql security definer set search_path='' as $$
 delete from auth.users where id=auth.uid();
$$;
revoke all on function public.remove_own_account() from public,anon;
grant execute on function public.remove_own_account() to authenticated;
commit;
