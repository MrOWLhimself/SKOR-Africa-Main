-- 1) Organisers who run a tournament inside a competition someone else created had no access to that competition,
--    so their dashboard showed the tournament under "Other tournaments" instead of the competition.
insert into public.competition_access (competition_id, user_id, user_email, email, role, status, permissions)
select distinct c.id, u.id::text, lower(u.email), lower(u.email), 'organizer', 'active', '[]'::jsonb
from public.tournaments t
join public.competitions c on c.id = t.competition_id
join auth.users u on u.id::text = t.created_by::text
where c.created_by::text is distinct from t.created_by::text
  and not exists (select 1 from public.competition_access a where a.competition_id = c.id
                  and (a.user_id = u.id::text or lower(a.user_email) = lower(u.email) or lower(a.email) = lower(u.email)));

-- Keep it that way: whoever creates a tournament in a competition gets organiser access to that competition.
create or replace function private.grant_tournament_creator_competition_access()
returns trigger language plpgsql security definer set search_path to '' as $function$
declare v_email text;
begin
  if new.competition_id is null or new.created_by is null then return new; end if;
  if exists (select 1 from public.competitions c where c.id = new.competition_id and c.created_by::text = new.created_by::text) then return new; end if;
  select lower(email) into v_email from auth.users where id::text = new.created_by::text;
  if v_email is null then return new; end if;
  if not exists (select 1 from public.competition_access a where a.competition_id = new.competition_id
                 and (a.user_id = new.created_by::text or lower(a.user_email) = v_email)) then
    insert into public.competition_access (competition_id, user_id, user_email, email, role, status, permissions)
    values (new.competition_id, new.created_by::text, v_email, v_email, 'organizer', 'active', '[]'::jsonb);
  end if;
  return new;
end $function$;
drop trigger if exists trg_grant_tournament_creator_competition_access on public.tournaments;
create trigger trg_grant_tournament_creator_competition_access after insert or update of competition_id on public.tournaments
  for each row execute function private.grant_tournament_creator_competition_access();

-- 2) Match Desk analysis events (tackle, pass...) failed: required client_event_id/captured_at never set.
create or replace function private.fill_analysis_event_client_fields()
returns trigger language plpgsql set search_path to '' as $function$
begin
  new.client_event_id := coalesce(new.client_event_id, new.idempotency_key, gen_random_uuid());
  new.captured_at := coalesce(new.captured_at, new.created_at, now());
  return new;
end $function$;
drop trigger if exists trg_fill_analysis_event_client_fields on public.match_analysis_events;
create trigger trg_fill_analysis_event_client_fields before insert on public.match_analysis_events
  for each row execute function private.fill_analysis_event_client_fields();
