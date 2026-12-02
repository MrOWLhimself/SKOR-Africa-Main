alter table public.commercial_campaign_placements
  add column if not exists booking_status text not null default 'confirmed',
  add column if not exists hold_expires_at timestamptz,
  add column if not exists booked_at timestamptz not null default now(),
  add column if not exists released_at timestamptz,
  add column if not exists release_reason text;

alter table public.commercial_campaign_placements drop constraint if exists commercial_campaign_placements_booking_status_check;
alter table public.commercial_campaign_placements add constraint commercial_campaign_placements_booking_status_check check (booking_status in ('hold','confirmed','released','cancelled'));

create index if not exists idx_commercial_booking_availability on public.commercial_campaign_placements(placement_id, competition_id, season_id, tournament_id, stage_id, match_id, starts_at, ends_at) where booking_status in ('hold','confirmed');

create or replace function private.commercial_booking_overlaps(p_placement_id uuid,p_competition_id text,p_season_id text,p_tournament_id text,p_stage_id text,p_match_id text,p_starts_at timestamptz,p_ends_at timestamptz,p_exclude_id uuid default null)
returns integer language sql stable security definer set search_path='' as $$
select count(*)::integer from public.commercial_campaign_placements cp join public.commercial_campaigns c on c.id=cp.campaign_id
where cp.placement_id=p_placement_id and cp.id is distinct from p_exclude_id and cp.booking_status in ('hold','confirmed')
and (cp.booking_status <> 'hold' or cp.hold_expires_at is null or cp.hold_expires_at > now())
and lower(coalesce(c.status,'draft')) not in ('completed','cancelled','rejected')
and cp.competition_id is not distinct from p_competition_id and cp.season_id is not distinct from p_season_id and cp.tournament_id is not distinct from p_tournament_id and cp.stage_id is not distinct from p_stage_id and cp.match_id is not distinct from p_match_id
and coalesce(cp.starts_at,c.starts_at,'-infinity'::timestamptz) < coalesce(p_ends_at,'infinity'::timestamptz)
and coalesce(cp.ends_at,c.ends_at,'infinity'::timestamptz) > coalesce(p_starts_at,'-infinity'::timestamptz); $$;

create or replace function private.validate_commercial_booking() returns trigger language plpgsql security definer set search_path='' as $$
declare v_rotation text; v_max integer; v_count integer; v_start timestamptz; v_end timestamptz; v_campaign public.commercial_campaigns%rowtype;
begin
if new.booking_status not in ('hold','confirmed') then return new; end if;
select * into v_campaign from public.commercial_campaigns where id=new.campaign_id; if not found then raise exception 'Campaign not found'; end if;
select rotation_mode,greatest(1,coalesce(max_active_campaigns,1)) into v_rotation,v_max from public.commercial_placements where id=new.placement_id; if v_rotation is null then raise exception 'Commercial placement not found'; end if;
v_start:=coalesce(new.starts_at,v_campaign.starts_at); v_end:=coalesce(new.ends_at,v_campaign.ends_at); if v_start is not null and v_end is not null and v_end<=v_start then raise exception 'Booking end must be after booking start'; end if;
v_count:=private.commercial_booking_overlaps(new.placement_id,new.competition_id,new.season_id,new.tournament_id,new.stage_id,new.match_id,v_start,v_end,new.id);
if v_rotation='exclusive' and v_count>0 then raise exception 'This exclusive sponsorship inventory is already booked for the selected scope and dates'; end if;
if v_rotation<>'exclusive' and v_count>=v_max then raise exception 'This sponsorship inventory has reached its active campaign capacity for the selected scope and dates'; end if; return new; end $$;

drop trigger if exists trg_validate_commercial_booking on public.commercial_campaign_placements;
create trigger trg_validate_commercial_booking before insert or update of placement_id,campaign_id,competition_id,season_id,tournament_id,stage_id,match_id,starts_at,ends_at,booking_status on public.commercial_campaign_placements for each row execute function private.validate_commercial_booking();

create or replace function public.get_commercial_inventory_availability(p_competition_id text default null,p_season_id text default null,p_tournament_id text default null,p_stage_id text default null,p_match_id text default null,p_starts_at timestamptz default null,p_ends_at timestamptz default null)
returns table(placement_id uuid,placement_key text,placement_name text,rotation_mode text,max_active_campaigns integer,active_bookings integer,available_capacity integer,is_available boolean)
language sql stable security definer set search_path='' as $$
select p.id,p.placement_key,p.name,p.rotation_mode,greatest(1,coalesce(p.max_active_campaigns,1)),private.commercial_booking_overlaps(p.id,p_competition_id,p_season_id,p_tournament_id,p_stage_id,p_match_id,p_starts_at,p_ends_at,null),greatest(0,greatest(1,coalesce(p.max_active_campaigns,1))-private.commercial_booking_overlaps(p.id,p_competition_id,p_season_id,p_tournament_id,p_stage_id,p_match_id,p_starts_at,p_ends_at,null)),case when p.rotation_mode='exclusive' then private.commercial_booking_overlaps(p.id,p_competition_id,p_season_id,p_tournament_id,p_stage_id,p_match_id,p_starts_at,p_ends_at,null)=0 else private.commercial_booking_overlaps(p.id,p_competition_id,p_season_id,p_tournament_id,p_stage_id,p_match_id,p_starts_at,p_ends_at,null)<greatest(1,coalesce(p.max_active_campaigns,1)) end
from public.commercial_placements p where p.availability_status in ('available','booked') order by p.surface,p.name; $$;
grant execute on function public.get_commercial_inventory_availability(text,text,text,text,text,timestamptz,timestamptz) to authenticated;
