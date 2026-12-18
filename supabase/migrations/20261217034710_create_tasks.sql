create schema if not exists private;

create table public.tasks (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  id uuid not null,
  title text not null constraint tasks_title_valid check (title <> ''),
  description text not null default '',
  status text not null default 'pending' constraint tasks_status_valid check (status in ('pending','completed')),
  priority text not null default 'medium' constraint tasks_priority_valid check (priority in ('low','medium','high')),
  deadline date constraint tasks_deadline_valid check (deadline between date '0001-01-01' and date '9999-12-31'),
  created_at timestamptz not null default statement_timestamp(),
  updated_at timestamptz not null default statement_timestamp(),
  primary key (user_id, id)
);

create index tasks_owner_list on public.tasks (user_id, status, created_at desc, id desc);

create function private.prepare_task() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  -- Match the ECMAScript trim character set, including nonbreaking spaces.
  new.title := btrim(new.title, U&'\0009\000A\000B\000C\000D\0020\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF');
  new.updated_at := statement_timestamp();
  return new;
end;
$$;
revoke execute on function private.prepare_task() from public, anon, authenticated;
create trigger prepare_task before insert or update on public.tasks
for each row execute function private.prepare_task();

alter table public.tasks enable row level security;
revoke all on public.tasks from public, anon, authenticated;
grant select, delete on public.tasks to authenticated;
grant insert (id,title,description,status,priority,deadline),
      update (title,description,status,priority,deadline) on public.tasks to authenticated;

create policy read_own on public.tasks for select to authenticated
  using (user_id = (select auth.uid()));
create policy create_own on public.tasks for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy edit_own on public.tasks for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy delete_own on public.tasks for delete to authenticated
  using (user_id = (select auth.uid()));
