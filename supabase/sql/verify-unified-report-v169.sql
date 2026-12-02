-- Run in a transaction as an authorized competition manager.
DO $checks$
declare n integer; a jsonb; b jsonb; old_console jsonb; ed jsonb; scoped jsonb; total bigint; parts bigint;
begin
 foreach n in array array[7,30,90,365,null] loop
  a:=public.get_competition_audience_report_v2('tasfued_freshers_cup',n,null);
  b:=public.build_competition_sponsor_report_v1('tasfued_freshers_cup',null,n);
  total:=(a#>>'{summary,views}')::bigint;
  if total<>(b#>>'{audience,page_views}')::bigint or a#>'{summary,visitors}' is distinct from b#>'{audience,unique_visitors}' or a#>'{summary,sessions}' is distinct from b#>'{audience,sessions}' then raise exception 'Audience reports disagree for range %',n; end if;
  select coalesce(sum((x->>'views')::bigint),0) into parts from jsonb_array_elements(a->'page_types')x;
  if parts<>total then raise exception 'Page types do not reconcile'; end if;
  select coalesce(sum((x->>'page_views')::bigint),0) into parts from jsonb_array_elements(a->'daily')x;
  if parts<>total then raise exception 'Daily views do not reconcile'; end if;
  select coalesce(sum((x->>'page_views')::bigint),0) into parts from jsonb_array_elements(a->'editions')x;
  if parts+(a#>>'{summary,competition_page_views}')::bigint+(a#>>'{summary,unassigned_edition_match_views}')::bigint<>total then raise exception 'Edition and landing-page views do not reconcile'; end if;
  select coalesce(sum((x->>'impressions')::bigint),0) into parts from jsonb_array_elements(b#>'{sponsor_performance,placements}')x;
  if parts<>(b#>>'{sponsor_performance,impressions}')::bigint then raise exception 'Ad placements do not reconcile'; end if;
  for ed in select value from jsonb_array_elements(a->'editions') loop
   scoped:=public.get_competition_audience_report_v2('tasfued_freshers_cup',n,ed->>'id');
   if (scoped#>>'{summary,views}')::bigint<>(ed->>'page_views')::bigint or (scoped#>>'{summary,competition_page_views}')::bigint<>0 then raise exception 'Edition filter leaks landing traffic or disagrees with breakdown'; end if;
  end loop;
 end loop;
 b:=public.build_competition_sponsor_report_v1('tasfued_freshers_cup',null,null);
 old_console:=public.get_my_competition_commercial_console('tasfued_freshers_cup');
 if b#>'{sponsor_performance,impressions}' is distinct from old_console#>'{totals,viewable_impressions}' or b#>'{sponsor_performance,clicks}' is distinct from old_console#>'{totals,clicks}' or b#>'{sponsor_performance,unique_sessions}' is distinct from old_console#>'{totals,unique_sessions}' then raise exception 'Canonical advertising differs from campaign delivery'; end if;
 b:=public.build_competition_sponsor_report_v1('tasfued_freshers_cup','b363bac0-2609-42f0-9dcc-2d5115861e4d',30);
 if b#>>'{sponsor,company_name}'<>'Midas Street Food' then raise exception 'Campaign sponsor filter failed'; end if;
 begin perform public.get_competition_audience_report_v2('tasfued_freshers_cup',30,'not-a-linked-edition'); raise exception 'TEST: unrelated tournament was accepted'; exception when others then if sqlerrm<>'Tournament does not belong to this competition' then raise; end if; end;
 begin perform public.build_competition_sponsor_report_v1('tasfued_freshers_cup','not-a-sponsor',30); raise exception 'TEST: unrelated sponsor was accepted'; exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claim.sub','',true);perform set_config('request.jwt.claims','{}',true);
 begin perform public.get_competition_audience_report_v2('tasfued_freshers_cup',30,null); raise exception 'TEST: unauthenticated audience call was accepted'; exception when insufficient_privilege then null; end;
 begin perform public.build_competition_sponsor_report_v1('tasfued_freshers_cup',null,30); raise exception 'TEST: unauthenticated sponsor call was accepted'; exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claim.sub','2593fc42-5ce1-47fa-a32f-4a1b588d8f5b',true);perform set_config('request.jwt.claims','{"sub":"2593fc42-5ce1-47fa-a32f-4a1b588d8f5b","role":"authenticated"}',true);
end $checks$;
