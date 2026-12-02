CREATE OR REPLACE FUNCTION private.can_manage_match(target_match_id text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select private.current_user_is_admin() or exists (
    select 1
    from public.matches m
    where m.id = target_match_id
      and (
        m.created_by = (select auth.uid())
        or private.can_manage_tournament(m.tournament_id)
        or exists(select 1 from public.game_events e where e.id=m.waug_event_id and private.waug_can(e.game_id,'result',e.sport_id))
      )
  );
$function$;
CREATE OR REPLACE FUNCTION public.shared_match_access_v1(p_match_id text) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $function$
 SELECT jsonb_build_object('can_edit',auth.uid() IS NOT NULL AND private.can_manage_match(p_match_id) AND
 (m.waug_event_id IS NULL OR EXISTS(SELECT 1 FROM public.game_events e WHERE e.id=m.waug_event_id AND private.waug_can(e.game_id,'result',e.sport_id))))
 FROM public.matches m WHERE m.id=p_match_id;
$function$;
REVOKE ALL ON FUNCTION public.shared_match_access_v1(text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.shared_match_access_v1(text) TO authenticated;
