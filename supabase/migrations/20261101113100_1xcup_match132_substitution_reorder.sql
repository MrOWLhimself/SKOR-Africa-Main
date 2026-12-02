-- One-off data fix (already applied in production 2026-11-01): 1xCup match 132, 64' ADEDAYO IBRAHIM on for CHIMEZIE EBUKA.
-- It had been held as "pending" because the player's 86' red card (shown from the bench, after he left) was wrongly counted.
-- Re-recorded in match-time order: the 83' substitution was taken out, the 64' one confirmed, then the 83' one re-recorded.
do $$
declare e public.match_events%rowtype; l public.match_events%rowtype;
begin
 select * into e from public.match_events where id='1xcup:v5:132:1816' and status='pending';
 if not found then return; end if;
 select * into l from public.match_events where id='1xcup:v5:132:1820';
 delete from public.match_events where id in (e.id,l.id);
 update public.match_lineup_players set subbed_in_minute=null where match_id=l.match_id and team_id=l.team_id and l.player_id in (tournament_player_id,player_id,id);
 update public.match_lineup_players set subbed_out_minute=null where match_id=l.match_id and team_id=l.team_id and l.related_player_id in (tournament_player_id,player_id,id);
 e.status:='confirmed'; e.metadata:=e.metadata-'review_reason';
 insert into public.match_events select (e).*;
 insert into public.match_events select (l).*;
end $$;
