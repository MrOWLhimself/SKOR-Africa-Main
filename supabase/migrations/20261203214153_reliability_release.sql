-- Respect underlying row visibility in public views.
alter view public.competition_player_rating_summary set (security_invoker=true);
alter view public.public_referee_assignments set (security_invoker=true);
-- Existing unread index is already appropriate; avoid redundant indexes.
alter policy app_notifications_mark_read on public.app_notifications using (user_id=(select auth.uid())) with check(user_id=(select auth.uid()));
alter policy app_notifications_self on public.app_notifications using(user_id=(select auth.uid()));
-- Explicit schema resolution for application helpers.
alter function public.sync_single_match_country_fields() set search_path=public,private,pg_temp;
alter function public.normalize_single_match_location_fields() set search_path=public,private,pg_temp;
alter function public.skor_norm_player_name(text) set search_path=public,private,pg_temp;
alter function public.skor_resolve_match_player(text,text,text,text) set search_path=public,private,pg_temp;
alter function public.skor_bind_lineup_player() set search_path=public,private,pg_temp;

alter table private.post_match_awards add column revoked_at timestamptz,add column revoked_by uuid,add column revoke_reason text;
drop index private.post_match_awards_match;
create unique index post_match_awards_match on private.post_match_awards(match_id) where revoked_at is null;
-- Retain old decisions while allowing a new reviewed decision after withdrawal.
do $$
declare d text;
begin
 select pg_get_functiondef('public.award_played_match(text,text,text,text,uuid,integer,integer)'::regprocedure) into d;
 d:=replace(d,'if found then'||chr(10)||'  if a.match_id','if found then'||chr(10)||'  if a.revoked_at is not null then raise exception ''This request was withdrawn. Refresh before creating a new decision''; end if;'||chr(10)||'  if a.match_id');
 execute d;
 select pg_get_functiondef('private.guard_post_match_award()'::regprocedure) into d;
 d:=replace(d,'where match_id=case when tg_op=''DELETE'' then old.id else new.id end;','where match_id=case when tg_op=''DELETE'' then old.id else new.id end and revoked_at is null;');
 -- A revoked decision still prevents deleting the match's audit history through its FK.
 execute d;
end $$;

create function public.withdraw_played_match_award(p_match_id text,p_award_id uuid,p_reason text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare m public.matches%rowtype;b public.matches%rowtype;a private.post_match_awards%rowtype;
begin
 if auth.uid() is null then raise exception 'Sign in first';end if;
 select * into m from public.matches where id=p_match_id for update;
 if not found or not coalesce(private.can_manage_tournament(m.tournament_id),false) then raise exception 'Only the competition organiser can withdraw this decision';end if;
 if length(trim(coalesce(p_reason,''))) not between 8 and 2000 then raise exception 'Explain the withdrawal in 8 to 2000 characters';end if;
 select * into a from private.post_match_awards where id=p_award_id and match_id=p_match_id for update;
 if not found then raise exception 'Decision not found. Refresh this match';end if;
 if a.revoked_at is not null then return jsonb_build_object('withdrawn',true,'repeated',true);end if;
 if m.awarded_decision->>'id' is distinct from a.id::text then raise exception 'Decision changed. Refresh this match';end if;
 b:=jsonb_populate_record(null::public.matches,a.before_match);
 update private.post_match_awards set revoked_at=now(),revoked_by=auth.uid(),revoke_reason=trim(p_reason) where id=a.id;
 -- Existing bracket triggers enforce downstream-match safety in this transaction.
 update public.matches set home_score=b.home_score,away_score=b.away_score,result_type=b.result_type,
 awarded_decision=b.awarded_decision,status=b.status,publication_status=b.publication_status,
 final_score_confirmation_status=b.final_score_confirmation_status,final_score_confirmed_at=b.final_score_confirmed_at,
 final_score_confirmed_by=b.final_score_confirmed_by,official_verified_lock=b.official_verified_lock,locked=b.locked,
 result_under_review=b.result_under_review,home_score_pens=b.home_score_pens,away_score_pens=b.away_score_pens,
 home_penalty_score=b.home_penalty_score,away_penalty_score=b.away_penalty_score,went_to_pens=b.went_to_pens,
 penalty_kicks=b.penalty_kicks,updated_at=now() where id=m.id;
 return jsonb_build_object('withdrawn',true,'home_score',b.home_score,'away_score',b.away_score);
end $$;
revoke all on function public.withdraw_played_match_award(text,uuid,text) from public,anon;
grant execute on function public.withdraw_played_match_award(text,uuid,text) to authenticated;
notify pgrst,'reload schema';
