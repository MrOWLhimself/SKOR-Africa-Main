create function public.waug_organizer_workspaces_v1(p_context text default null,p_identity text default null) returns jsonb language sql stable security definer set search_path='' as $$
select jsonb_build_object('rows',coalesce(jsonb_agg(jsonb_build_object('sport_id',s.id,'name',t.name,'slug',s.slug,'competition_id',s.competition_id,'tournament_id',s.tournament_id,'season_id',t.season_id,'can_view',private.waug_can(s.game_id,'view',s.id)) order by s.display_order),'[]'::jsonb))
from public.game_sports s join public.tournaments t on t.id=s.tournament_id
where private.is_waug_game(s.game_id) and auth.uid() is not null and
(case when p_context is null then private.waug_can(s.game_id,'view',s.id) when p_context='tournament' then p_identity=t.id when p_context='competition' then p_identity=s.competition_id else false end);
$$;
revoke all on function public.waug_organizer_workspaces_v1(text,text) from public,anon,authenticated;
grant execute on function public.waug_organizer_workspaces_v1(text,text) to authenticated;
