-- A sponsor may propose an image for a booked placement. Only its rights owner
-- may activate it. Existing approved creative stays live during review.
alter table public.commercial_placements
  add column if not exists desktop_width integer,
  add column if not exists desktop_height integer,
  add column if not exists mobile_width integer,
  add column if not exists mobile_height integer,
  add column if not exists max_file_mb integer not null default 5;

update public.commercial_placements
set desktop_width = case format when 'leaderboard' then 970 when 'banner' then 728 else 600 end,
    desktop_height = case format when 'leaderboard' then 250 when 'banner' then 90 else 300 end,
    mobile_width = case format when 'leaderboard' then 320 when 'banner' then 320 else 300 end,
    mobile_height = case format when 'leaderboard' then 100 when 'banner' then 100 else 250 end
where desktop_width is null or desktop_height is null or mobile_width is null or mobile_height is null;

create table if not exists public.commercial_creative_submissions (
  id uuid primary key default gen_random_uuid(),
  campaign_placement_id uuid not null references public.commercial_campaign_placements(id) on delete cascade,
  campaign_id uuid not null references public.commercial_campaigns(id) on delete cascade,
  sponsor_id uuid not null references public.commercial_sponsors(id) on delete cascade,
  submitted_by uuid not null references auth.users(id),
  image_url text not null,
  destination_url text,
  alt_text text,
  image_width integer not null,
  image_height integer not null,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  reviewed_by uuid references auth.users(id),
  reviewed_at timestamptz,
  rejection_reason text,
  creative_id uuid references public.commercial_creatives(id),
  created_at timestamptz not null default now()
);
create index if not exists commercial_creative_submissions_assignment_idx
  on public.commercial_creative_submissions(campaign_placement_id,created_at desc);
create unique index if not exists commercial_creative_submissions_one_pending_idx
  on public.commercial_creative_submissions(campaign_placement_id) where status='pending';
alter table public.commercial_creative_submissions enable row level security;
revoke all on public.commercial_creative_submissions from public, anon, authenticated;

create or replace function public.get_my_sponsor_creative_workspace()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid(); v_email text;
begin
  if v_uid is null then raise exception 'Authentication required'; end if;
  select lower(email) into v_email from auth.users where id=v_uid and deleted_at is null;
  return coalesce((select jsonb_agg(jsonb_build_object(
    'assignment_id',cp.id,'campaign_id',c.id,'campaign_name',c.name,'campaign_status',c.status,
    'sponsor_name',s.brand_name,'placement_id',p.id,'placement_name',p.name,'placement_key',p.placement_key,
    'surface',p.surface,'format',p.format,'desktop_width',p.desktop_width,'desktop_height',p.desktop_height,
    'mobile_width',p.mobile_width,'mobile_height',p.mobile_height,'max_file_mb',p.max_file_mb,
    'assignment_status',cp.status,'current_image_url',cr.metadata->>'creative_url',
    'submission_id',sub.id,'submission_status',sub.status,'submitted_image_url',sub.image_url,
    'rejection_reason',sub.rejection_reason
  ) order by c.created_at desc,p.name)
  from public.commercial_campaign_placements cp
  join public.commercial_campaigns c on c.id=cp.campaign_id
  join public.commercial_sponsors s on s.id=c.sponsor_id
  join public.commercial_placements p on p.id=cp.placement_id
  left join public.commercial_creatives cr on cr.id=cp.creative_id
  left join lateral (select x.* from public.commercial_creative_submissions x
    where x.campaign_placement_id=cp.id order by x.created_at desc limit 1) sub on true
  where exists (select 1 from public.commercial_sponsor_users u where u.sponsor_id=c.sponsor_id
    and u.status in ('active','invited') and (u.user_id=v_uid or (u.user_id is null and lower(u.email)=v_email)))
  ),'[]'::jsonb);
end $$;

create or replace function public.submit_my_sponsor_banner(
  p_assignment_id uuid,p_image_url text,p_destination_url text,p_alt_text text,p_image_width integer,p_image_height integer
) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid(); v_email text; v_row record; v_id uuid;
begin
  if v_uid is null then raise exception 'Authentication required'; end if;
  select lower(email) into v_email from auth.users where id=v_uid and deleted_at is null;
  select cp.id,c.id campaign_id,c.sponsor_id,p.desktop_width,p.desktop_height,p.mobile_width,p.mobile_height
    into v_row from public.commercial_campaign_placements cp
    join public.commercial_campaigns c on c.id=cp.campaign_id
    join public.commercial_placements p on p.id=cp.placement_id
    where cp.id=p_assignment_id and cp.booking_status='confirmed'
    and exists (select 1 from public.commercial_sponsor_users u where u.sponsor_id=c.sponsor_id
      and u.role in ('manager','owner') and u.status in ('active','invited')
      and (u.user_id=v_uid or (u.user_id is null and lower(u.email)=v_email)));
  if not found then raise exception 'Sponsor assignment access required'; end if;
  if length(p_image_url)>2048 or p_image_url !~ '^https://[^[:space:]]+$' then raise exception 'An HTTPS image URL is required'; end if;
  if p_destination_url is not null and p_destination_url <> '' and (length(p_destination_url)>2048 or p_destination_url !~ '^https://[^[:space:]]+$') then raise exception 'An HTTPS destination URL is required'; end if;
  if (p_image_width,p_image_height) is distinct from (v_row.desktop_width,v_row.desktop_height)
    then raise exception 'Banner dimensions do not match this placement'; end if;
  update public.commercial_creative_submissions set status='rejected',reviewed_at=now(),rejection_reason='Superseded by a new submission'
    where campaign_placement_id=p_assignment_id and status='pending';
  insert into public.commercial_creative_submissions(campaign_placement_id,campaign_id,sponsor_id,submitted_by,image_url,destination_url,alt_text,image_width,image_height)
    values(p_assignment_id,v_row.campaign_id,v_row.sponsor_id,v_uid,p_image_url,nullif(p_destination_url,''),nullif(p_alt_text,''),p_image_width,p_image_height)
    returning id into v_id;
  return v_id;
end $$;

create or replace function public.get_my_organizer_creative_reviews(p_campaign_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or not private.can_manage_commercial_campaign(p_campaign_id) then raise exception 'Campaign management required'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'campaign_id',s.campaign_id,'assignment_id',s.campaign_placement_id,
    'placement_name',p.name,'placement_key',p.placement_key,'image_url',s.image_url,'destination_url',s.destination_url,
    'alt_text',s.alt_text,'width',s.image_width,'height',s.image_height,'status',s.status,'created_at',s.created_at,
    'current_image_url',cr.metadata->>'creative_url') order by s.created_at desc)
    from public.commercial_creative_submissions s
    join public.commercial_campaign_placements cp on cp.id=s.campaign_placement_id
    join public.commercial_placements p on p.id=cp.placement_id
    left join public.commercial_creatives cr on cr.id=cp.creative_id
    where s.campaign_id=p_campaign_id and s.status='pending'),'[]'::jsonb);
end $$;

create or replace function public.review_sponsor_banner(p_submission_id uuid,p_approve boolean,p_reason text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_row record; v_creative uuid;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  select s.*,cp.placement_id into v_row from public.commercial_creative_submissions s
    join public.commercial_campaign_placements cp on cp.id=s.campaign_placement_id
    where s.id=p_submission_id and s.status='pending' for update of s;
  if not found then raise exception 'Pending submission not found'; end if;
  if not private.can_manage_commercial_campaign(v_row.campaign_id) then raise exception 'Campaign management required'; end if;
  if p_approve then
    insert into public.commercial_creatives(campaign_id,name,creative_type,destination_url,alt_text,status,approved_by,approved_at,metadata)
      values(v_row.campaign_id,'Sponsor banner for '||v_row.placement_id::text,'image',v_row.destination_url,v_row.alt_text,
        'approved',auth.uid(),now(),jsonb_build_object('creative_url',v_row.image_url,'width',v_row.image_width,'height',v_row.image_height))
      returning id into v_creative;
    update public.commercial_campaign_placements set creative_id=v_creative where id=v_row.campaign_placement_id;
  end if;
  update public.commercial_creative_submissions set status=case when p_approve then 'approved' else 'rejected' end,
    reviewed_by=auth.uid(),reviewed_at=now(),rejection_reason=case when p_approve then null else left(coalesce(p_reason,'Creative rejected by organiser'),500) end,
    creative_id=v_creative where id=p_submission_id;
  return jsonb_build_object('status',case when p_approve then 'approved' else 'rejected' end,'creative_id',v_creative);
end $$;

revoke all on function public.get_my_sponsor_creative_workspace() from public,anon;
revoke all on function public.submit_my_sponsor_banner(uuid,text,text,text,integer,integer) from public,anon;
revoke all on function public.get_my_organizer_creative_reviews(uuid) from public,anon;
revoke all on function public.review_sponsor_banner(uuid,boolean,text) from public,anon;
grant execute on function public.get_my_sponsor_creative_workspace() to authenticated;
grant execute on function public.submit_my_sponsor_banner(uuid,text,text,text,integer,integer) to authenticated;
grant execute on function public.get_my_organizer_creative_reviews(uuid) to authenticated;
grant execute on function public.review_sponsor_banner(uuid,boolean,text) to authenticated;
