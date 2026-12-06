-- Run after setup-auth.sql. Account writes are restricted to the server function.
begin;
create or replace function public.coach_calendar_manage_account(actor uuid, target uuid, login_id text, display_name text default null, coach_role text default null)
returns void language plpgsql security definer set search_path='' as $$
declare coach_key text; rev bigint;
begin
 if not exists(select 1 from public.coach_calendar_profiles where id=actor and active and role='Admin') then
  raise exception 'Administrator access required' using errcode='42501';
 end if;
 if login_id is null or length(trim(login_id)) not between 1 and 160 then raise exception 'Enter a valid SportSync ID'; end if;
 select revision into rev from public.coach_calendar_revision where id=1 for update;
 if display_name is null then
  update public.coach_calendar_profiles set sportsync_id=trim(login_id) where id=target;
  if not found then raise exception 'Account not found'; end if;
 else
  if rev=0 then raise exception 'Save a programme first to initialise shared data'; end if;
  if length(trim(display_name)) not between 1 and 160 or coach_role not in ('Assistant Coach','Head Coach') or coach_role is null then raise exception 'Invalid coach details'; end if;
  if coach_role='Assistant Coach' then
   coach_key := gen_random_uuid()::text;
   insert into coach_calendar_private.coaches(id,position,data)
   values(coach_key,(select coalesce(max(position),0)+1 from coach_calendar_private.coaches),jsonb_build_object('id',coach_key,'name',trim(display_name)));
  end if;
  insert into public.coach_calendar_profiles(id,full_name,sportsync_id,coach_id,role)
  values(target,trim(display_name),trim(login_id),coach_key,coach_role);
 end if;
 update public.coach_calendar_revision set revision=revision+1,updated_at=now() where id=1;
end $$;
revoke all on function public.coach_calendar_manage_account(uuid,uuid,text,text,text) from public,anon,authenticated;
grant execute on function public.coach_calendar_manage_account(uuid,uuid,text,text,text) to service_role;
-- Edit coach details atomically, preserving existing coach/auth identities.
create or replace function public.coach_calendar_edit_account(actor uuid, target uuid, login_id text, display_name text, coach_role text, enabled boolean)
returns void language plpgsql security definer set search_path='' as $$
declare old public.coach_calendar_profiles; coach_key text;
begin
 perform 1 from public.coach_calendar_revision where id=1 for update;
 if not exists(select 1 from public.coach_calendar_profiles where id=actor and active and role='Admin') then
  raise exception 'Administrator access required' using errcode='42501'; end if;
 select * into old from public.coach_calendar_profiles where id=target for update;
 if not found then raise exception 'Account not found'; end if;
 if login_id is null or length(trim(login_id)) not between 1 and 160 or display_name is null or length(trim(display_name)) not between 1 and 160 or enabled is null then raise exception 'Enter a name and SportSync ID'; end if;
 if old.role='Admin' then
  if coach_role is distinct from 'Admin' or enabled is distinct from old.active then raise exception 'Admin role and access cannot be changed in coach settings'; end if;
 elsif coach_role is null or coach_role not in ('Assistant Coach','Head Coach') then raise exception 'Choose a coach role'; end if;
 coach_key := old.coach_id;
 if coach_role='Assistant Coach' and coach_key is null then
  coach_key := gen_random_uuid()::text;
  insert into coach_calendar_private.coaches(id,position,data) values(coach_key,(select coalesce(max(position),0)+1 from coach_calendar_private.coaches),jsonb_build_object('id',coach_key,'name',trim(display_name)));
 elsif coach_key is not null then
  update coach_calendar_private.coaches set data=jsonb_set(data,'{name}',to_jsonb(trim(display_name))) where id=coach_key;
 end if;
 if old.role='Head Coach' and old.full_name is distinct from trim(display_name) then
  update coach_calendar_private.sessions set data=jsonb_set(data,'{headCoachName}',to_jsonb(trim(display_name))) where lower(trim(data->>'headCoachName'))=lower(trim(old.full_name));
 end if;
 update public.coach_calendar_profiles set full_name=trim(display_name),sportsync_id=trim(login_id),role=coach_role,active=enabled,coach_id=coach_key where id=target;
 update public.coach_calendar_revision set revision=revision+1,updated_at=now() where id=1;
end $$;
revoke all on function public.coach_calendar_edit_account(uuid,uuid,text,text,text,boolean) from public,anon,authenticated;
grant execute on function public.coach_calendar_edit_account(uuid,uuid,text,text,text,boolean) to service_role;
commit;
