-- Run AFTER setup-demo.sql. Preserves existing records; disables anonymous RPC access.
begin;
create table if not exists public.coach_calendar_profiles (
 id uuid primary key references auth.users(id) on delete cascade,
 full_name text not null check(length(trim(full_name))>0),
 sportsync_id text not null check(length(trim(sportsync_id))>0),
 coach_id text,
 role text not null check(role in ('Admin','Head Coach','Assistant Coach')),
 active boolean not null default true,
 check(role <> 'Assistant Coach' or coach_id is not null)
);
alter table public.coach_calendar_profiles add column if not exists sportsync_id_normalized text generated always as (lower(trim(sportsync_id))) stored;
alter table public.coach_calendar_profiles add column if not exists full_name_normalized text generated always as (lower(trim(full_name))) stored;
-- A lead head coach manages assignments and attendance for every programme.
alter table public.coach_calendar_profiles add column if not exists lead boolean not null default false;
update public.coach_calendar_profiles set lead=true where role='Head Coach' and lower(trim(sportsync_id))='demo-head';
create unique index if not exists cc_profile_login_id on public.coach_calendar_profiles(lower(trim(sportsync_id)));
create unique index if not exists cc_head_profile_name on public.coach_calendar_profiles(lower(trim(full_name))) where role='Head Coach';
create unique index if not exists cc_profile_coach_id on public.coach_calendar_profiles(coach_id) where coach_id is not null;
alter table public.coach_calendar_profiles enable row level security;
revoke all on public.coach_calendar_profiles from public,anon,authenticated;
grant select on public.coach_calendar_profiles to authenticated;
grant all on public.coach_calendar_profiles to service_role;
drop policy if exists own_profile on public.coach_calendar_profiles;
create policy own_profile on public.coach_calendar_profiles for select to authenticated using (id=auth.uid());
revoke all on public.coach_calendar_revision from anon;
drop policy if exists demo_revision_read on public.coach_calendar_revision;
create policy demo_revision_read on public.coach_calendar_revision for select to authenticated using(exists(select 1 from public.coach_calendar_profiles where id=auth.uid() and active));

-- Atomically rate-limit identifier/password attempts. Only the server function can call this.
create table if not exists coach_calendar_private.login_attempts(key text primary key, started timestamptz not null, attempts integer not null);
alter table coach_calendar_private.login_attempts enable row level security;
revoke all on coach_calendar_private.login_attempts from public,anon,authenticated;
create or replace function public.coach_calendar_login_attempt(bucket text) returns boolean
language plpgsql security definer set search_path='' as $$
declare amount integer;
begin
 insert into coach_calendar_private.login_attempts values(bucket,now(),1)
 on conflict(key) do update set attempts=case when coach_calendar_private.login_attempts.started<now()-interval '15 minutes' then 1 else coach_calendar_private.login_attempts.attempts+1 end,
 started=case when coach_calendar_private.login_attempts.started<now()-interval '15 minutes' then now() else coach_calendar_private.login_attempts.started end returning attempts into amount;
 delete from coach_calendar_private.login_attempts where started<now()-interval '1 day';
 return amount<=10;
end $$;
revoke all on function public.coach_calendar_login_attempt(text) from public,anon,authenticated;
grant execute on function public.coach_calendar_login_attempt(text) to service_role;

create or replace function coach_calendar_private.authorize_save(previous jsonb, proposed jsonb) returns void
language plpgsql security definer set search_path='' as $$
declare p public.coach_calendar_profiles; item jsonb; old_item jsonb; field text; key text; nested_key text; owned text[]; own_records text[]; assignment_ids text[];
begin
 select * into p from public.coach_calendar_profiles where id=auth.uid() and active;
 if not found then raise exception 'Approved account required' using errcode='42501'; end if;
 if p.role='Admin' then return; end if;
 if previous is null then raise exception 'Admin must initialise the database' using errcode='42501'; end if;
 -- All non-admin changes are limited to explicit collections below.
 if (previous - array['audit','assignments','requests','attendance','availability','availabilitySlots','availabilitySubmissions','drafts','submissions']) is distinct from
    (proposed - array['audit','assignments','requests','attendance','availability','availabilitySlots','availabilitySubmissions','drafts','submissions']) then
  raise exception 'Only admin may change programmes, coaches or reports' using errcode='42501'; end if;
 if jsonb_array_length(proposed->'audit')<>jsonb_array_length(previous->'audit')+1 or ((proposed->'audit')-0) is distinct from previous->'audit' then raise exception 'Audit history cannot be changed' using errcode='42501'; end if;
 if p.role='Assistant Coach' then
  foreach field in array array['assignments','attendance'] loop
   if proposed->field is distinct from previous->field then raise exception 'Assignment and attendance changes require a head coach' using errcode='42501'; end if;
  end loop;
  foreach field in array array['availability','availabilitySlots','availabilitySubmissions'] loop
   if (coalesce(proposed->field,'{}')-p.coach_id) is distinct from (coalesce(previous->field,'{}')-p.coach_id) then raise exception 'Cannot change another coach' using errcode='42501'; end if;
  end loop;
  select coalesce(array_agg(a->>'id'),'{}') into assignment_ids from jsonb_array_elements(previous->'assignments') a where a->>'coachId'=p.coach_id and not coalesce((a->>'cancelled')::boolean,false);
  for key in select jsonb_object_keys(coalesce(previous->'drafts','{}')||coalesce(proposed->'drafts','{}')) loop
   if proposed->'drafts'->key is distinct from previous->'drafts'->key and not key=any(assignment_ids) then raise exception 'Cannot verify another assignment' using errcode='42501'; end if;
  end loop;
  for item in select value from jsonb_array_elements(previous->'submissions') loop
   if not (proposed->'submissions') @> jsonb_build_array(item) then raise exception 'Submitted evidence is immutable' using errcode='42501'; end if;
  end loop;
  for item in select value from jsonb_array_elements(proposed->'submissions') loop
   if not (previous->'submissions') @> jsonb_build_array(item) then
    if item->>'coachId' is distinct from p.coach_id then raise exception 'Cannot submit for another coach' using errcode='42501'; end if;
    for key in select jsonb_object_keys(item->'records') loop
     if not key=any(assignment_ids) then raise exception 'Invalid submitted assignment' using errcode='42501'; end if;
    end loop;
   end if;
  end loop;
  for item in select value from jsonb_array_elements(previous->'requests') loop
   if not (proposed->'requests') @> jsonb_build_array(item) then raise exception 'Cannot change existing requests' using errcode='42501'; end if;
  end loop;
  for item in select value from jsonb_array_elements(proposed->'requests') loop
   if not (previous->'requests') @> jsonb_build_array(item) and (item->>'status' is distinct from 'Pending' or not coalesce((item->>'assignmentId')=any(assignment_ids),false)) then raise exception 'Invalid change request' using errcode='42501'; end if;
  end loop;
 else
  select coalesce(array_agg(s->>'id'),'{}') into owned from jsonb_array_elements(previous->'sessions') s where (p.lead or lower(trim(s->>'headCoachName'))=lower(trim(p.full_name))) and not coalesce((s->>'cancelled')::boolean,false);
  foreach field in array array['availability','availabilitySubmissions','drafts','submissions'] loop
   if coalesce(proposed->field,'null') is distinct from coalesce(previous->field,'null') then raise exception 'Cannot change coach submissions' using errcode='42501'; end if;
  end loop;
  for item in select value from jsonb_array_elements(previous->'assignments') loop
   select value into old_item from jsonb_array_elements(proposed->'assignments') where value->>'id'=item->>'id';
   if old_item is null or (old_item is distinct from item and (not coalesce((item->>'sessionId')=any(owned),false) or old_item->>'sessionId' is distinct from item->>'sessionId' or old_item->>'coachId' is distinct from item->>'coachId')) then raise exception 'Cannot change assignments outside your programmes' using errcode='42501'; end if;
  end loop;
  for item in select value from jsonb_array_elements(proposed->'assignments') loop
   if not exists(select 1 from jsonb_array_elements(previous->'assignments') a where a->>'id'=item->>'id') and not (item->>'sessionId')=any(owned) then raise exception 'Cannot assign outside your programmes' using errcode='42501'; end if;
  end loop;
  select coalesce(array_agg(a->>'id'),'{}') into assignment_ids from jsonb_array_elements(proposed->'assignments') a where (a->>'sessionId')=any(owned);
  -- A head coach's own attendance ('hc:<session id>') only for sessions they are personally in charge of.
  select coalesce(array_agg('hc:'||(s->>'id')),'{}') into own_records from jsonb_array_elements(previous->'sessions') s where lower(trim(s->>'headCoachName'))=lower(trim(p.full_name)) and not coalesce((s->>'cancelled')::boolean,false);
  for key in select jsonb_object_keys(coalesce(previous->'attendance','{}')||coalesce(proposed->'attendance','{}')) loop
   if proposed->'attendance'->key is distinct from previous->'attendance'->key and not key=any(assignment_ids) and not key=any(own_records) then raise exception 'Cannot record attendance outside your programmes' using errcode='42501'; end if;
  end loop;
  for item in select value from jsonb_array_elements(previous->'requests') loop
   select value into old_item from jsonb_array_elements(proposed->'requests') where value->>'id'=item->>'id';
   if old_item is null or (old_item is distinct from item and (not (item->>'assignmentId')=any(assignment_ids) or (old_item-'status') is distinct from (item-'status') or old_item->>'status' not in ('Approved','Rejected'))) then raise exception 'Invalid request decision' using errcode='42501'; end if;
  end loop;
  if jsonb_array_length(proposed->'requests')<>jsonb_array_length(previous->'requests') then raise exception 'Head coaches cannot create requests' using errcode='42501'; end if;
  for key in select jsonb_object_keys(coalesce(previous->'availabilitySlots','{}')||coalesce(proposed->'availabilitySlots','{}')) loop
   for nested_key in select jsonb_object_keys(coalesce(previous->'availabilitySlots'->key,'{}')||coalesce(proposed->'availabilitySlots'->key,'{}')) loop
    if proposed->'availabilitySlots'->key->nested_key is distinct from previous->'availabilitySlots'->key->nested_key and not nested_key=any(owned) then raise exception 'Cannot change availability outside your programmes' using errcode='42501'; end if;
   end loop;
  end loop;
 end if;
end $$;
revoke all on function coach_calendar_private.authorize_save(jsonb,jsonb) from public,anon,authenticated;

create or replace function public.coach_calendar_read() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare current_revision bigint; result jsonb; table_name text; part jsonb;
begin
  if not exists(select 1 from public.coach_calendar_profiles where id=auth.uid() and active) then raise exception 'Approved account required' using errcode='42501'; end if;
  -- Shared lock prevents a mixed snapshot while a save updates several tables.
  select revision into current_revision from public.coach_calendar_revision where id=1 for share;
  if current_revision=0 then return jsonb_build_object('revision',0,'state',null); end if;
  result := '{"schema":1,"legacyDemoRemoved":true}'::jsonb;
  foreach table_name in array array['sessions','coaches','assignments','submissions','requests','audit'] loop
    execute format('select coalesce(jsonb_agg(data order by position), ''[]''::jsonb) from coach_calendar_private.%I',table_name) into part;
    result := result || jsonb_build_object(table_name,part);
  end loop;
  foreach table_name in array array['availability','availabilitySlots','availabilitySubmissions','attendance','drafts','resolutions','finalised'] loop
    execute format('select coalesce(jsonb_object_agg(id,data), ''{}''::jsonb) from coach_calendar_private.%I',table_name) into part;
    result := result || jsonb_build_object(table_name,part);
  end loop;
  return jsonb_build_object('revision',current_revision,'state',result);
end $$;

create or replace function public.coach_calendar_save(expected_revision bigint, next_state jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare current_revision bigint; table_name text; items jsonb; id_expression text;
begin
  if not exists(select 1 from public.coach_calendar_profiles where id=auth.uid() and active) then raise exception 'Approved account required' using errcode='42501'; end if;
  if expected_revision is null or expected_revision < 0 then raise exception 'Invalid revision'; end if;
  select revision into current_revision from public.coach_calendar_revision where id=1 for update;
  if current_revision <> expected_revision then raise exception 'Another workstation changed the demo. Review the latest data and try again.' using errcode='40001'; end if;
  if next_state is null or next_state->>'schema' is distinct from '1' or octet_length(next_state::text)>5000000 then raise exception 'Invalid or oversized demo data (maximum 5 MB).'; end if;
  perform coach_calendar_private.authorize_save((public.coach_calendar_read())->'state',next_state);
  if jsonb_array_length(next_state->'audit') > 0 then next_state := jsonb_set(next_state,'{audit,0,actor}',to_jsonb((select full_name from public.coach_calendar_profiles where id=auth.uid()))); end if;
  foreach table_name in array array['sessions','coaches','assignments','submissions','requests','audit'] loop
    items := next_state->table_name;
    if jsonb_typeof(items) is distinct from 'array' then raise exception 'Invalid array: %',table_name; end if;
    if table_name='coaches' and jsonb_array_length(items)=0 then raise exception 'At least one coach is required'; end if;
    if exists(select 1 from jsonb_array_elements(items) e where jsonb_typeof(e) <> 'object') then raise exception 'Invalid record in %',table_name; end if;
    -- Arrays with IDs preserve identity; submissions/audit preserve exact history order.
    id_expression := case when table_name in ('sessions','coaches','assignments','requests') then 'value->>''id''' else 'ordinality::text' end;
    execute format('insert into coach_calendar_private.%I as target (id,position,data) select %s, ordinality::integer, value from jsonb_array_elements($1) with ordinality on conflict(id) do update set position=excluded.position,data=excluded.data where target.data is distinct from excluded.data or target.position <> excluded.position',table_name,id_expression) using items;
    execute format('delete from coach_calendar_private.%I where id not in (select %s from jsonb_array_elements($1) with ordinality)',table_name,id_expression) using items;
  end loop;
  foreach table_name in array array['availability','availabilitySlots','availabilitySubmissions','attendance','drafts','resolutions','finalised'] loop
    items := coalesce(next_state->table_name,'{}'::jsonb);
    if jsonb_typeof(items) is distinct from 'object' then raise exception 'Invalid object: %',table_name; end if;
    execute format('insert into coach_calendar_private.%I as target (id,data) select key,value from jsonb_each($1) on conflict(id) do update set data=excluded.data where target.data is distinct from excluded.data',table_name) using items;
    execute format('delete from coach_calendar_private.%I where id not in (select key from jsonb_each($1))',table_name) using items;
  end loop;
  update public.coach_calendar_revision set revision=current_revision+1,updated_at=now() where id=1;
  return public.coach_calendar_read();
end $$;

revoke all on function public.coach_calendar_read() from public,anon;
revoke all on function public.coach_calendar_save(bigint,jsonb) from public,anon;
grant execute on function public.coach_calendar_read() to authenticated;
grant execute on function public.coach_calendar_save(bigint,jsonb) to authenticated;
commit;
