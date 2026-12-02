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
