set lock_timeout='5s';set statement_timeout='30s';
do $patch$ declare b text; begin select pg_get_functiondef('private.football_substitution_apply_v161()'::regprocedure) into b;
b:=replace(b,'and player_id=new.player_id;', 'and new.player_id in(player_id,tournament_player_id,lineup_player_id);'||chr(10)||' update public.match_lineup_players set subbed_out_minute=new.minute where match_id=new.match_id and team_id=new.team_id and new.player_id in(tournament_player_id,player_id,id) and (is_starting or subbed_in_minute is not null);');execute b;end $patch$;
