drop view if exists public.tournament_player_market_values;
create view public.tournament_player_market_values as
with player_totals as (
 select tournament_id,coalesce(profile_id,user_id,sport_person_id::text,id) identity_key,
 sum(coalesce(appearances,0))::bigint appearances,sum(coalesce(goals,0))::bigint goals,sum(coalesce(assists,0))::bigint assists,sum(coalesce(motm_awards,0))::bigint motm_awards,sum(coalesce(red_cards,0))::bigint red_cards,sum(coalesce(yellow_cards,0))::bigint yellow_cards,
 case when sum(coalesce(rating_count,0))>0 then sum(coalesce(avg_rating,0)*coalesce(rating_count,0))/sum(coalesce(rating_count,0)) else max(coalesce(avg_rating,0)) end avg_rating
 from public.tournament_players where lower(coalesce(registration_status,status,'active')) not in ('rejected','released') group by tournament_id,coalesce(profile_id,user_id,sport_person_id::text,id)
), active_players as (
 select tp.*,coalesce(tp.profile_id,tp.user_id,tp.sport_person_id::text,tp.id) identity_key from public.tournament_players tp where lower(coalesce(tp.status,tp.registration_status,'active')) not in ('transferred_out','released','rejected','inactive')
)
select ap.tournament_id,ap.id tournament_player_id,ap.profile_id,ap.user_id,ap.club_id,ap.team_id,ap.display_name,
 greatest(100,100+coalesce(pt.appearances,0)*15+coalesce(pt.goals,0)*80+coalesce(pt.assists,0)*50+coalesce(pt.motm_awards,0)*60+floor(coalesce(pt.avg_rating,0)*20)::bigint-coalesce(pt.red_cards,0)*40-coalesce(pt.yellow_cards,0)*10)::bigint market_value,
 c.name club_name,coalesce(pt.appearances,0) tournament_appearances,coalesce(pt.goals,0) tournament_goals,coalesce(pt.assists,0) tournament_assists
from active_players ap join player_totals pt on pt.tournament_id=ap.tournament_id and pt.identity_key=ap.identity_key left join public.clubs c on c.id=ap.club_id;
grant select on public.tournament_player_market_values to anon,authenticated;

create or replace function public.cancel_tournament_transfer_bid_v1(p_offer_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare o public.tournament_transfer_offers%rowtype;
begin if auth.uid() is null then raise exception 'Authentication required'; end if; select * into o from public.tournament_transfer_offers where id=p_offer_id for update; if not found then raise exception 'Transfer offer not found'; end if; if o.status<>'submitted' then raise exception 'Only an unanswered bid can be withdrawn'; end if; if not private.can_manage_club(o.to_club_id) and not private.current_user_is_admin() then raise exception 'Buying club manager permission required'; end if; perform private.release_transfer_offer_reserve(o.id); update public.tournament_transfer_offers set status='cancelled',updated_at=now() where id=o.id returning * into o; return to_jsonb(o); end; $$;
grant execute on function public.cancel_tournament_transfer_bid_v1(uuid) to authenticated;

create or replace function private.guard_tournament_transfer_limits_v1() returns trigger language plpgsql security definer set search_path='' as $$
declare o public.tournament_transfer_offers%rowtype; w public.tournament_transfer_windows%rowtype; s public.tournament_transfer_settings%rowtype; il integer; ol integer; ic integer; oc integer;
begin select * into o from public.tournament_transfer_offers where id=new.transfer_offer_id; select * into w from public.tournament_transfer_windows where id=o.window_id; select * into s from public.tournament_transfer_settings where tournament_id=new.tournament_id; il:=coalesce(w.max_incoming,s.max_incoming_per_window,0); ol:=coalesce(w.max_outgoing,s.max_outgoing_per_window,0); select count(*) into ic from public.tournament_player_transfer_history h join public.tournament_transfer_offers x on x.id=h.transfer_offer_id where h.tournament_id=new.tournament_id and h.to_club_id=new.to_club_id and x.window_id=o.window_id; select count(*) into oc from public.tournament_player_transfer_history h join public.tournament_transfer_offers x on x.id=h.transfer_offer_id where h.tournament_id=new.tournament_id and h.from_club_id=new.from_club_id and x.window_id=o.window_id; if il>0 and ic>=il then raise exception 'Buying club has reached the transfer window incoming-player limit'; end if; if ol>0 and oc>=ol then raise exception 'Selling club has reached the transfer window outgoing-player limit'; end if; return new; end; $$;
drop trigger if exists guard_tournament_transfer_limits_v1 on public.tournament_player_transfer_history;
create trigger guard_tournament_transfer_limits_v1 before insert on public.tournament_player_transfer_history for each row execute function private.guard_tournament_transfer_limits_v1();

create or replace function private.close_competing_transfer_bids_v1() returns trigger language plpgsql security definer set search_path='' as $$
declare r record; begin for r in select id from public.tournament_transfer_offers where tournament_id=new.tournament_id and tournament_player_id=new.old_tournament_player_id and id<>new.transfer_offer_id and status in ('submitted','seller_accepted','player_accepted') for update loop perform private.release_transfer_offer_reserve(r.id); update public.tournament_transfer_offers set status='cancelled',organizer_note=coalesce(organizer_note,'Player transferred through another accepted offer'),updated_at=now() where id=r.id; end loop; return new; end; $$;
drop trigger if exists close_competing_transfer_bids_v1 on public.tournament_player_transfer_history;
create trigger close_competing_transfer_bids_v1 after insert on public.tournament_player_transfer_history for each row execute function private.close_competing_transfer_bids_v1();

drop policy if exists transfer_offers_public_read on public.tournament_transfer_offers;
drop policy if exists transfer_offers_scoped_read on public.tournament_transfer_offers;
create policy transfer_offers_scoped_read on public.tournament_transfer_offers for select using (status='completed' or private.current_user_is_admin() or private.can_manage_tournament(tournament_id) or private.can_manage_club(from_club_id) or private.can_manage_club(to_club_id) or coalesce(player_user_id,'')=coalesce(auth.uid()::text,''));
