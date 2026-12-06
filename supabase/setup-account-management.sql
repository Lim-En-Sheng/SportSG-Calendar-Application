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
commit;
