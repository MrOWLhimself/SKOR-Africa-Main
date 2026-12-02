-- Coaches may print blank fixture-specific slips, without gaining official-report access.
create or replace function private.can_print_substitutions_v156(p_match_id text) returns boolean
language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and exists (
  select 1 from public.matches m where m.id=p_match_id and (
   private.phase4_can_generate_document(m.tournament_id,m.id)
   or exists(select 1 from public.teams t where t.id in (m.home_team_id,m.away_team_id) and t.manager_user_id=auth.uid()::text)
   or exists(select 1 from public.team_registrations tr where tr.team_id in (m.home_team_id,m.away_team_id) and tr.manager_user_id=auth.uid()::text and lower(coalesce(tr.status,'')) not in ('rejected','cancelled','canceled','revoked'))
   or exists(select 1 from public.club_roles cr where cr.club_id in (m.home_club_id,m.away_club_id,(select t.club_id from public.teams t where t.id=m.home_team_id),(select t.club_id from public.teams t where t.id=m.away_team_id)) and cr.user_id=auth.uid()::text and lower(cr.status)='active' and lower(cr.role) in ('owner','admin','manager','coach'))
  )
 );
$$;
revoke all on function private.can_print_substitutions_v156(text) from public,anon,authenticated;
-- Preserve the existing strict can_view and can_generate permissions.
create or replace function public.get_match_document_access(p_match_id text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare m public.matches%rowtype; allowed boolean:=false;
begin
 if auth.uid() is null then return jsonb_build_object('authenticated',false,'can_view',false,'can_generate',false,'can_print_substitutions',false); end if;
 select * into m from public.matches where id=p_match_id;
 if not found then raise exception 'Match not found'; end if;
 allowed:=private.phase4_can_generate_document(m.tournament_id,p_match_id);
 return jsonb_build_object('authenticated',true,'can_view',allowed,'can_generate',allowed,'can_print_substitutions',private.can_print_substitutions_v156(p_match_id),'tournament_id',m.tournament_id);
end $$;
revoke all on function public.get_match_document_access(text) from public,anon;
grant execute on function public.get_match_document_access(text) to authenticated;
