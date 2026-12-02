create or replace function public.track_organizer_campaign_click(p_code text)
returns void language sql security definer set search_path='' as $$
  update public.organizer_campaign_links set clicks=clicks+1,updated_at=now() where code=p_code and is_active=true;
$$;
revoke all on function public.track_organizer_campaign_click(text) from public;
grant execute on function public.track_organizer_campaign_click(text) to anon, authenticated;

create or replace function private.sync_organizer_campaign_conversion()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if new.referral_code is not null and new.converted_user_id is not null and (old.converted_user_id is null or old.converted_user_id is distinct from new.converted_user_id) then
    update public.organizer_campaign_links set registrations=registrations+1,updated_at=now() where code=new.referral_code;
  end if;
  return new;
end; $$;
drop trigger if exists sync_organizer_campaign_conversion on public.growth_attributions;
create trigger sync_organizer_campaign_conversion after update on public.growth_attributions for each row execute function private.sync_organizer_campaign_conversion();

create or replace function private.sync_organizer_campaign_competition()
returns trigger language plpgsql security definer set search_path='' as $$
declare v_code text;
begin
  select referral_code into v_code from public.growth_attributions where converted_user_id=new.created_by and referral_code is not null order by first_seen_at limit 1;
  if v_code is not null then update public.organizer_campaign_links set competitions_created=competitions_created+1,updated_at=now() where code=v_code; end if;
  update public.organizer_followup_queue set status='cancelled' where user_id=new.created_by and status in ('pending','ready');
  return new;
end; $$;
drop trigger if exists cancel_followups_after_competition on public.competitions;
create trigger cancel_followups_after_competition after insert on public.competitions for each row when (new.created_by is not null) execute function private.sync_organizer_campaign_competition();

create or replace function public.claim_due_organizer_followups()
returns integer language plpgsql security definer set search_path='' as $$
declare v_count int;
begin
  with due as (
    update public.organizer_followup_queue q set status='ready'
    where q.status='pending' and q.scheduled_for <= now()
      and not exists(select 1 from public.competitions c where c.created_by=q.user_id)
    returning q.*
  ), emails as (
    insert into public.email_notifications(to_email,recipient_email,subject,body,status,template_key,category,actor_user_id,metadata)
    select coalesce(d.payload->>'email',u.email),coalesce(d.payload->>'email',u.email),
      case d.template_key when 'create_first_competition' then 'Your first SKOR competition is ready to start' else 'Complete your SKOR organizer setup' end,
      case d.template_key when 'create_first_competition' then 'Your organizer account is active. Create your first competition, connect registration and publish your public page. Open https://skor.africa/create/competition' else 'Continue your SKOR organizer setup at https://skor.africa/dashboard or book onboarding at https://skor.africa/book-demo' end,
      'pending',d.template_key,'onboarding',d.user_id,jsonb_build_object('organizer_followup_id',d.id)
    from due d join auth.users u on u.id=d.user_id where d.channel='email'
    returning 1
  ) select count(*) into v_count from due;
  return v_count;
end; $$;
revoke all on function public.claim_due_organizer_followups() from public, anon, authenticated;
grant execute on function public.claim_due_organizer_followups() to service_role;
