-- Run with psql as postgres against a disposable local stack.
begin;
do $$
declare
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  task_id uuid := gen_random_uuid();
  col text;
begin
  if (select count(*) from pg_class where oid in
      ('public.tasks'::regclass, 'private.extraction_limits'::regclass) and relrowsecurity) <> 2 then
    raise exception 'Expected RLS on both tables';
  end if;
  if has_any_column_privilege('anon', 'public.tasks', 'SELECT,INSERT,UPDATE')
     or has_table_privilege('anon', 'public.tasks', 'DELETE,TRUNCATE')
     or has_table_privilege('authenticated', 'public.tasks', 'TRUNCATE') then
    raise exception 'Unexpected task privileges';
  end if;
  foreach col in array array['user_id','created_at','updated_at'] loop
    if has_column_privilege('authenticated', 'public.tasks', col, 'INSERT,UPDATE') then
      raise exception 'Writable protected column %', col;
    end if;
  end loop;
  if has_function_privilege('anon', 'public.reserve_extraction()', 'EXECUTE')
     or not has_function_privilege('authenticated', 'public.reserve_extraction()', 'EXECUTE')
     or has_function_privilege('authenticated', 'private.prepare_task()', 'EXECUTE')
     or exists (select 1 from pg_proc where prosecdef and oid in
       ('public.reserve_extraction()'::regprocedure, 'private.prepare_task()'::regprocedure)) then
    raise exception 'Unexpected function privileges';
  end if;

  insert into auth.users(id) values (a), (b);
  insert into public.tasks(user_id,id,title) values (a,task_id,'First'), (b,task_id,'Second');
  insert into private.extraction_limits(user_id) values (a), (b);
  delete from auth.users where id = a;
  if exists (select from public.tasks where user_id = a)
     or exists (select from private.extraction_limits where user_id = a)
     or not exists (select from public.tasks where user_id = b and id = task_id)
     or not exists (select from private.extraction_limits where user_id = b) then
    raise exception 'Account deletion did not isolate dependent rows';
  end if;
end $$;
rollback;
