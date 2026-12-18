create table private.extraction_limits (
  user_id uuid primary key references auth.users(id) on delete cascade,
  calls timestamptz[] not null default '{}' check (cardinality(calls) <= 5)
);
alter table private.extraction_limits enable row level security;
revoke all on private.extraction_limits from public, anon, authenticated;
grant usage on schema private to authenticated;
grant select, insert (user_id), update (calls) on private.extraction_limits to authenticated;
create policy read_limit on private.extraction_limits for select to authenticated
  using (user_id = (select auth.uid()));
create policy init_limit on private.extraction_limits for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy update_limit on private.extraction_limits for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Return 0 for a reservation or the remaining whole seconds before retry.
create function public.reserve_extraction() returns integer
language plpgsql security invoker set search_path = '' as $$
declare
  caller uuid := auth.uid();
  recent timestamptz[];
  observed timestamptz;
begin
  if caller is null then raise insufficient_privilege; end if;
  insert into private.extraction_limits (user_id) values (caller) on conflict do nothing;
  select calls into strict recent from private.extraction_limits where user_id = caller for update;
  -- Measure after taking the per-account lock, including any time spent waiting.
  observed := clock_timestamp();
  recent := array(select t from unnest(recent) t where t > observed - interval '60 seconds' order by t);
  if cardinality(recent) >= 5 then
    return greatest(1, ceil(extract(epoch from recent[1] + interval '60 seconds' - observed))::int);
  end if;
  update private.extraction_limits set calls = array_append(recent, observed) where user_id = caller;
  return 0;
end;
$$;
revoke execute on function public.reserve_extraction() from public, anon;
grant execute on function public.reserve_extraction() to authenticated;
