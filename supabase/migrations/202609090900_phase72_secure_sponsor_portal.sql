create or replace function public.get_my_sponsor_portal() returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  account_email text;
  sponsor_ids text[];
  primary_sponsor jsonb;
begin
  if uid is null then raise exception 'Authentication required'; end if;
  select lower(email) into account_email from auth.users where id=uid and deleted_at is null;
  if account_email is null then raise exception 'Verified account email is required'; end if;

  select array_agg(s.id order by s.created_at desc),(array_agg(to_jsonb(s) order by s.created_at desc))[1]
  into sponsor_ids,primary_sponsor from public.tournament_sponsors s
  where lower(nullif(btrim(s.contact_email),''))=account_email;

  if coalesce(cardinality(sponsor_ids),0)=0 then
    return jsonb_build_object('authorized',false,'email',account_email,'sponsor',null,
      'metrics','[]'::jsonb,'competitions','[]'::jsonb,'tournaments','[]'::jsonb);
  end if;

  return jsonb_build_object(
    'authorized',true,'email',account_email,'sponsor',primary_sponsor-'paystack_reference'-'created_by',
    'metrics',coalesce((select jsonb_agg(jsonb_build_object(
      'id',m.id,'sponsor_id',m.sponsor_id,'sponsor_name',m.sponsor_name,'tournament_id',m.tournament_id,
      'competition_id',m.competition_id,'season_id',m.season_id,'match_id',m.match_id,'placement',m.placement,
      'metric_type',m.metric_type,'page_path',m.page_path,'description',m.description,'created_at',m.created_at,
      'date',m.date,'impressions',m.impressions,'engagements',m.engagements,'clicks',m.clicks,
      'checkins',m.checkins,'lead_captures',m.lead_captures,'campaign_value',m.campaign_value,
      'last_event_type',m.last_event_type,'last_event_at',m.last_event_at
    ) order by m.created_at desc) from public.sponsor_metrics m where m.sponsor_id=any(sponsor_ids)),'[]'::jsonb),
    'competitions',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'name',c.name,'logo_url',c.logo_url,
      'sport',c.sport,'slug',c.slug,'status',c.status)) from public.competitions c where c.id in
      (select distinct m.competition_id from public.sponsor_metrics m where m.sponsor_id=any(sponsor_ids) and m.competition_id is not null)),'[]'::jsonb),
    'tournaments',coalesce((select jsonb_agg(jsonb_build_object('id',t.id,'name',t.name,'logo_url',t.logo_url,
      'sport',t.sport,'slug',t.slug,'status',t.status)) from public.tournaments t where t.id in
      (select distinct m.tournament_id from public.sponsor_metrics m where m.sponsor_id=any(sponsor_ids) and m.tournament_id is not null)),'[]'::jsonb)
  );
end; $$;

revoke all on function public.get_my_sponsor_portal() from public,anon;
grant execute on function public.get_my_sponsor_portal() to authenticated,service_role;
