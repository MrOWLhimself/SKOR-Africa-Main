CREATE OR REPLACE FUNCTION private.skor_media_can_manage(p_match text, p_tournament text, p_competition text, p_club text)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare t text := p_tournament;
begin
  if auth.uid() is null then return false; end if;
  if coalesce(public.is_admin(), false) or private.newsroom_role() = 'publisher' then return true; end if;
  if p_match is not null then select coalesce(t, m.tournament_id) into t from public.matches m where m.id = p_match; end if;
  if t is not null and private.can_manage_tournament(t) then return true; end if;
  if p_competition is not null and coalesce(private.can_manage_competition(p_competition), false) then return true; end if;
  if p_club is not null and private.can_manage_club(p_club) then return true; end if;
  return false;
end $function$

