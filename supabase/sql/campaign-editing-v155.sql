create table public.commercial_campaign_change_requests (
 id uuid primary key default gen_random_uuid(), campaign_id uuid not null references public.commercial_campaigns(id),
 requested_by uuid not null, changes jsonb not null, status text not null default 'pending' check(status in('pending','approved','rejected')),
 created_at timestamptz not null default now(), reviewed_at timestamptz, reviewed_by uuid
);
alter table public.commercial_campaign_change_requests enable row level security;
revoke all on public.commercial_campaign_change_requests from anon,authenticated;
grant all on public.commercial_campaign_change_requests to service_role;

create or replace function private.campaign_editor_v155(p_campaign uuid,p_changes jsonb default null,p_request uuid default null,p_approve boolean default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare c public.commercial_campaigns%rowtype; a public.commercial_creatives%rowtype;
 org boolean; sponsor boolean; changes jsonb; request public.commercial_campaign_change_requests%rowtype; v_creative uuid;
begin
 if auth.uid() is null then raise exception 'Authentication required';end if;
 select * into c from public.commercial_campaigns where id=p_campaign for update;
 if not found then raise exception 'Campaign not found';end if;
 org:=private.can_manage_commercial_campaign(c.id);
 sponsor:=exists(select 1 from public.commercial_sponsor_users u where u.sponsor_id=c.sponsor_id and u.status in('active','invited') and u.role in('owner','manager','editor') and
  (u.user_id=auth.uid() or (lower(u.email)=(select lower(email) from auth.users where id=auth.uid() and email_confirmed_at is not null))));
 if not coalesce(org,false) and not sponsor then raise exception 'Campaign editing access required';end if;
 if p_changes is null and p_request is null then
  return jsonb_build_object('campaign',to_jsonb(c),'can_publish',org,'creatives',coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at,x.id) from public.commercial_creatives x where x.campaign_id=c.id),'[]'::jsonb),
   'requests',case when org then coalesce((select jsonb_agg(to_jsonb(r) order by r.created_at) from public.commercial_campaign_change_requests r where r.campaign_id=c.id and r.status='pending'),'[]'::jsonb) else '[]'::jsonb end);
 end if;
 if p_request is not null then
  if not org then raise exception 'Organizer approval required';end if;
  select * into request from public.commercial_campaign_change_requests where id=p_request and campaign_id=c.id and status='pending' for update;
  if not found then raise exception 'Request already reviewed or unavailable';end if;
  if p_approve is not true then
   update public.commercial_campaign_change_requests set status='rejected',reviewed_at=now(),reviewed_by=auth.uid() where id=request.id;
   return jsonb_build_object('success',true,'status','rejected');
  end if;
  p_changes:=request.changes;
 end if;
 if jsonb_typeof(p_changes)<>'object' then raise exception 'Changes must be an object';end if;
 changes:=jsonb_build_object('name',trim(p_changes->>'name'),'cta_label',trim(p_changes->>'cta_label'),
  'destination_url',trim(p_changes->>'destination_url'),'image_url',trim(p_changes->>'image_url'),'creative_id',p_changes->>'creative_id');
 if coalesce(length(changes->>'name'),0) not between 1 and 160 then raise exception 'Enter a campaign name of up to 160 characters';end if;
 if coalesce(length(changes->>'cta_label'),0)>80 then raise exception 'Button text must be 80 characters or less';end if;
 if nullif(changes->>'destination_url','') is not null and changes->>'destination_url' not like 'https://%' then raise exception 'Destination must start with https://';end if;
 if nullif(changes->>'image_url','') is not null and changes->>'image_url' not like 'https://%' then raise exception 'Banner must use an https:// URL';end if;
 v_creative:=nullif(changes->>'creative_id','')::uuid;
 if v_creative is not null then
  select * into a from public.commercial_creatives where id=v_creative and campaign_id=c.id for update;
  if not found then raise exception 'Creative does not belong to this campaign';end if;
 end if;
 if not org then
  insert into public.commercial_campaign_change_requests(campaign_id,requested_by,changes) values(c.id,auth.uid(),changes) returning * into request;
  return jsonb_build_object('success',true,'status','pending','request_id',request.id);
 end if;
 update public.commercial_campaigns set name=changes->>'name',cta_label=nullif(changes->>'cta_label',''),destination_url=nullif(changes->>'destination_url',''),updated_at=now() where id=c.id;
 if v_creative is not null then
  update public.commercial_creatives set cta_label=nullif(changes->>'cta_label',''),destination_url=nullif(changes->>'destination_url',''),
   metadata=case when nullif(changes->>'image_url','') is null then metadata else coalesce(metadata,'{}'::jsonb)||jsonb_build_object('creative_url',changes->>'image_url') end,updated_at=now() where id=a.id;
 end if;
 if p_request is not null then update public.commercial_campaign_change_requests set status='approved',reviewed_at=now(),reviewed_by=auth.uid() where id=p_request;end if;
 return jsonb_build_object('success',true,'status','saved');
end $$;
revoke all on function private.campaign_editor_v155(uuid,jsonb,uuid,boolean) from public,anon;
grant execute on function private.campaign_editor_v155(uuid,jsonb,uuid,boolean) to authenticated;
create or replace function public.campaign_editor_v155(p_campaign uuid,p_changes jsonb default null,p_request uuid default null,p_approve boolean default null)
returns jsonb language sql security invoker set search_path='' as $$select private.campaign_editor_v155(p_campaign,p_changes,p_request,p_approve)$$;
revoke all on function public.campaign_editor_v155(uuid,jsonb,uuid,boolean) from public,anon;
grant execute on function public.campaign_editor_v155(uuid,jsonb,uuid,boolean) to authenticated;
notify pgrst,'reload schema';
