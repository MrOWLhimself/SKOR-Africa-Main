set lock_timeout='5s';
set statement_timeout='30s';
insert into public.email_templates(id,name,category,audience,trigger_event,subject_template,description,status,is_transactional,preheader_template,title_template,body_template,button_label_template,button_url_template,variables,version,channels)
values
 ('club_welcome','New club welcome','Club operations','Club Manager','Club created','Welcome to SKOR Africa, {{club_name}}','Welcomes a new permanent club and links its management tools.','active',true,'Your permanent club identity is ready.','Welcome, {{club_name}}','Your SKOR Africa club profile has been created. Open your club dashboard to manage the club profile, build your squad and access player invitation links. Competition registration and approval are handled separately.','Manage your club','{{club_url}}','["club_name","club_url"]',1,'["email"]'),
 ('team_registration_received','Competition registration received','Club operations','Club Manager','Team registration received','Registration received: {{team_name}}','Acknowledges the competition entry and explains its current status.','active',true,'Your entry for {{tournament_name}} has been received.','Registration received','We received {{team_name}} for {{tournament_name}}. Current registration status: {{registration_status}}. Registration fee: {{registration_fee}} {{currency_code}}. Check your team dashboard for approval, payment and squad requirements. This acknowledgement does not replace an approval or payment receipt.','View your registration','{{team_url}}','["team_name","tournament_name","registration_status","registration_fee","currency_code","team_url"]',1,'["email"]')
on conflict(id) do nothing;
insert into public.communication_triggers(event_key,name,description,template_id,category,recipient_strategy,channels,status,delay_seconds,max_attempts)
values ('club.created','Club welcome','A permanent club identity was created.','club_welcome','transactional','club_manager','["email"]','active',15,3),
 ('team.registration.received','Team registration received','Acknowledgement for a competition entry.','team_registration_received','transactional','team_manager','["email"]','active',15,3)
on conflict(event_key) do nothing;
update public.email_templates set status='active',body_template='The fixture {{home_team}} vs {{away_team}} has changed. Previous: {{old_match_date}} at {{old_match_time}}, {{old_venue}}. Updated: {{match_date}} at {{match_time}}, {{venue}}. Check the Match Centre for the latest details.',button_label_template='View updated fixture',button_url_template='{{match_url}}',updated_at=now(),version=version+1 where id='fixture_changed';
update public.email_templates set body_template='{{team_name}} has been approved for {{tournament_name}}. Open your team dashboard to check squad requirements and prepare for your fixtures.',button_label_template='Open team dashboard',button_url_template='{{team_url}}',updated_at=now(),version=version+1 where id='team_registration_approved';
-- WhatsApp is not available. These two registration messages are transactional email.
update public.communication_triggers set category='transactional',channels='["email"]',updated_at=now() where event_key='team.registration.approved';
create or replace function private.capture_club_welcome_v161() returns trigger language plpgsql security definer set search_path='' as $$
begin
 perform private.add_communication_event('club.created','club.created:'||new.id,jsonb_build_object('club_id',new.id,'club_name',new.name,'club_url','https://skor.africa/club-manager-dashboard?club='||new.id),null,null,new.id,null);
 return new;
end $$;
revoke all on function private.capture_club_welcome_v161() from public,anon,authenticated;
create trigger capture_club_welcome_v161 after insert on public.clubs for each row execute function private.capture_club_welcome_v161();
create or replace function private.capture_team_registration_communication_event() returns trigger language plpgsql security definer set search_path='' as $$
declare t public.tournaments%rowtype; payload jsonb;
begin
 select * into t from public.tournaments where id=new.tournament_id;
 payload:=jsonb_build_object('team_id',new.id,'team_name',new.name,'manager_user_id',new.manager_user_id,'manager_email',new.manager_email,'manager_phone',new.captain_whatsapp,'tournament_name',t.name,'registration_status',new.registration_status,'registration_fee',coalesce(new.amount_due,0),'currency_code',coalesce(nullif(t.currency_code,''),'NGN'),'team_url','https://skor.africa/team-dashboard?team='||new.id);
 if tg_op='INSERT' and new.tournament_id is not null then
  perform private.add_communication_event('team.registration.received','team.received:'||new.id,payload,new.tournament_id,new.competition_id,new.club_id,null);
 end if;
 if lower(coalesce(new.registration_status,'')) in ('approved','confirmed','paid') and (tg_op='INSERT' or old.registration_status is distinct from new.registration_status) then
  perform private.add_communication_event('team.registration.approved','team.approved:'||new.id||':'||lower(new.registration_status),payload,new.tournament_id,new.competition_id,new.club_id,null);
 end if;
 return new;
end $$;
notify pgrst,'reload schema';
