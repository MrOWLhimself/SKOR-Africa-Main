create or replace function public.get_match_document_access(p_match_id text)
returns jsonb
language plpgsql
stable
security definer
set search_path=''
as $$
declare m public.matches%rowtype; allowed boolean:=false;
begin
  if auth.uid() is null then return jsonb_build_object('authenticated',false,'can_view',false,'can_generate',false); end if;
  select * into m from public.matches where id=p_match_id; if not found then raise exception 'Match not found'; end if;
  allowed:=private.phase4_can_generate_document(m.tournament_id,p_match_id);
  return jsonb_build_object('authenticated',true,'can_view',allowed,'can_generate',allowed,'tournament_id',m.tournament_id);
end $$;
revoke all on function public.get_match_document_access(text) from public,anon;
grant execute on function public.get_match_document_access(text) to authenticated;

-- get_match_verification_diagnostics is extended in production to return actor_permissions
-- so the UI only offers sign-off actions the current actor is actually allowed to perform.
