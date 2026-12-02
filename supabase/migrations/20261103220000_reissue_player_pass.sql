-- Applied live. Organiser or club manager issues a new pass code for a lost card; the old card stops working at once.
create or replace function public.skor_reissue_player_pass(p_player_id text)
returns jsonb language plpgsql security definer set search_path to '' as $function$
declare tp public.tournament_players; code text;
begin
  select * into tp from public.tournament_players where id = p_player_id for update;
  if tp.id is null then raise exception 'Player not found'; end if;
  if auth.uid() is null or not (private.can_manage_tournament(tp.tournament_id) or (tp.team_id is not null and private.can_manage_team(tp.team_id))) then
    raise exception 'Organiser or club manager access required' using errcode = '42501';
  end if;
  loop
    code := upper(substr(md5(gen_random_uuid()::text), 1, 10));
    exit when not exists (select 1 from public.tournament_players where pass_code = code);
  end loop;
  update public.tournament_players set pass_code = code where id = tp.id;
  return jsonb_build_object('id', tp.id, 'pass_code', code);
end $function$;
grant execute on function public.skor_reissue_player_pass(text) to authenticated;
revoke execute on function public.skor_reissue_player_pass(text) from anon;
