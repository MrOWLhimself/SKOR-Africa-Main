-- Test the real editor body against session-local tables and synthetic identities only.
begin;
create temp table editor_templates as select (select to_jsonb(c) from public.commercial_campaigns c where id='3eef7469-2800-4ef8-a847-71dba099e213') campaign,(select to_jsonb(c) from public.commercial_creatives c where campaign_id='3eef7469-2800-4ef8-a847-71dba099e213' limit 1) creative;
create temp table commercial_campaigns(like public.commercial_campaigns including defaults);
create temp table commercial_creatives(like public.commercial_creatives including defaults);
create temp table commercial_sponsor_users(like public.commercial_sponsor_users including defaults);
create temp table commercial_campaign_change_requests(like public.commercial_campaign_change_requests including defaults);
create temp table users(id uuid,email text,email_confirmed_at timestamptz);
create function pg_temp.can_manage_commercial_campaign(uuid) returns boolean language sql as $$select auth.uid()='11111111-1111-4111-8111-111111111111'::uuid$$;
do $test$
declare definition text;t record;cid uuid:='44444444-4444-4444-8444-444444444444';creative uuid:='55555555-5555-4555-8555-555555555555';rid uuid;response jsonb;
begin
 select * into t from editor_templates;
 definition:=pg_get_functiondef('private.campaign_editor_v155(uuid,jsonb,uuid,boolean)'::regprocedure);
 definition:=replace(replace(replace(replace(definition,'private.campaign_editor_v155','pg_temp.campaign_editor_v155'),'private.can_manage_commercial_campaign','pg_temp.can_manage_commercial_campaign'),'public.','pg_temp.'),'auth.users','pg_temp.users');
 execute definition;
 insert into pg_temp.commercial_campaigns select * from jsonb_populate_record(null::pg_temp.commercial_campaigns,t.campaign||jsonb_build_object('id',cid,'name','Original','created_by','11111111-1111-4111-8111-111111111111'));
 insert into pg_temp.commercial_creatives select * from jsonb_populate_record(null::pg_temp.commercial_creatives,t.creative||jsonb_build_object('id',creative,'campaign_id',cid));
 insert into pg_temp.commercial_sponsor_users(id,sponsor_id,user_id,email,role,status) select gen_random_uuid(),sponsor_id,'22222222-2222-4222-8222-222222222222','sponsor@example.test','manager','active' from pg_temp.commercial_campaigns where id=cid;
 perform set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',true);
 response:=pg_temp.campaign_editor_v155(cid,jsonb_build_object('name','Sponsor proposal','creative_id',creative,'cta_label','Order now','destination_url','https://example.test/order','budget_minor',999999));
 if response->>'status'<>'pending' then raise exception 'Sponsor bypassed approval';end if;
 if (select name from pg_temp.commercial_campaigns where id=cid)<>'Original' then raise exception 'Live campaign changed before approval';end if;
 rid:=(response->>'request_id')::uuid;
 if (select changes ? 'budget_minor' from pg_temp.commercial_campaign_change_requests where id=rid) then raise exception 'Protected field accepted';end if;
 perform set_config('request.jwt.claim.sub','33333333-3333-4333-8333-333333333333',true);
 begin
  perform pg_temp.campaign_editor_v155(cid);
  raise exception 'Unrelated account accessed campaign';
 exception when others then if sqlerrm<>'Campaign editing access required' then raise;end if;end;
 perform set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
 response:=pg_temp.campaign_editor_v155(cid,null,rid,true);
 if (select name from pg_temp.commercial_campaigns where id=cid)<>'Sponsor proposal' then raise exception 'Approved changes not applied';end if;
 if (select destination_url from pg_temp.commercial_creatives where id=creative)<>'https://example.test/order' then raise exception 'Creative link not updated';end if;
 if (select status from pg_temp.commercial_campaign_change_requests where id=rid)<>'approved' then raise exception 'Approval not recorded';end if;
 begin
  perform pg_temp.campaign_editor_v155(cid,jsonb_build_object('name','Bad URL','destination_url','javascript:alert(1)'));
  raise exception 'Unsafe link accepted';
 exception when others then if sqlerrm<>'Destination must start with https://' then raise;end if;end;
end $test$;
select 'PASS: sponsor changes await approval; organizer approval updates campaign and creative; unrelated accounts, protected fields and unsafe links rejected (temporary tables only)' result;
rollback;
