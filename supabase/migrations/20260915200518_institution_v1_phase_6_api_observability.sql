-- Phase 6 controlled API, webhooks, embeds, observability and commercial network scope.

create table public.platform_api_consumers (
 id uuid primary key default gen_random_uuid(),
 sport_organization_id uuid references public.sport_organizations(id) on delete restrict,
 name text not null,
 contact_user_id uuid not null references auth.users(id) on delete restrict,
 product_key text not null default 'api.v1',
 entitlement_id uuid references public.commercial_entitlement_grants(id) on delete set null,
 allowed_scopes text[] not null default '{}',
 rate_limit_per_minute integer not null default 60 check(rate_limit_per_minute between 1 and 10000),
 status text not null default 'pending' check(status in ('pending','active','suspended','revoked')),
 created_at timestamptz not null default now(),updated_at timestamptz not null default now()
);

create table public.platform_api_keys (
 id uuid primary key default gen_random_uuid(),
 consumer_id uuid not null references public.platform_api_consumers(id) on delete cascade,
 label text not null,
 key_prefix text not null,
 key_hash text not null unique,
 scopes text[] not null default '{}',
 status text not null default 'active' check(status in ('active','revoked','expired')),
 expires_at timestamptz,last_used_at timestamptz,revoked_at timestamptz,
 created_by uuid not null references auth.users(id) on delete restrict,
 created_at timestamptz not null default now()
);

create table public.platform_api_usage_events (
 id bigint generated always as identity primary key,
 api_key_id uuid not null references public.platform_api_keys(id) on delete restrict,
 resource text not null,
 request_units integer not null default 1 check(request_units>0),
 status_code integer not null,
 request_fingerprint text,
 occurred_at timestamptz not null default now(),
 metadata jsonb not null default '{}'::jsonb
);

create table public.partner_webhook_endpoints (
 id uuid primary key default gen_random_uuid(),
 consumer_id uuid not null references public.platform_api_consumers(id) on delete cascade,
 endpoint_url text not null check(endpoint_url ~ '^https://'),
 event_types text[] not null,
 signing_secret_hash text not null,
 encrypted_signing_secret text,
 status text not null default 'pending' check(status in ('pending','active','paused','revoked')),
 created_by uuid not null references auth.users(id) on delete restrict,
 created_at timestamptz not null default now(),updated_at timestamptz not null default now(),
 unique(consumer_id,endpoint_url)
);

create table public.partner_webhook_deliveries (
 id uuid primary key default gen_random_uuid(),
 endpoint_id uuid not null references public.partner_webhook_endpoints(id) on delete cascade,
 event_type text not null,event_id text not null,payload jsonb not null,
 signature_version text not null default 'v1',status text not null default 'queued' check(status in ('queued','delivering','delivered','retry','failed','cancelled')),
 attempt_count integer not null default 0,next_attempt_at timestamptz,last_status_code integer,last_error_code text,
 idempotency_key text not null unique,created_at timestamptz not null default now(),delivered_at timestamptz
);

create table public.public_embed_tokens (
 id uuid primary key default gen_random_uuid(),
 consumer_id uuid references public.platform_api_consumers(id) on delete cascade,
 token_prefix text not null,token_hash text not null unique,
 widget_types text[] not null default array['fixtures','results','standings'],
 allowed_origins text[] not null default '{}',
 scope jsonb not null default '{}'::jsonb,
 status text not null default 'active' check(status in ('active','revoked','expired')),
 expires_at timestamptz,created_by uuid references auth.users(id) on delete set null,created_at timestamptz not null default now()
);

create table public.network_observability_events (
 id bigint generated always as identity primary key,
 event_category text not null check(event_category in ('public_route','search','ranking','feed','notification','api','webhook','embed','reconciliation','recalculation')),
 operation text not null,status text not null check(status in ('success','warning','error')),
 error_code text,duration_ms integer,entity_type text,entity_id text,
 occurred_at timestamptz not null default now(),metadata jsonb not null default '{}'::jsonb
);

create table public.commercial_campaign_scopes (
 id uuid primary key default gen_random_uuid(),
 campaign_id uuid not null references public.commercial_campaigns(id) on delete cascade,
 scope_type text not null check(scope_type in ('platform','institution','sport','competition','page_type','broad_geography')),
 scope_id text not null,allocation_weight numeric not null default 1 check(allocation_weight>0),
 created_at timestamptz not null default now(),unique(campaign_id,scope_type,scope_id)
);

create table public.commercial_network_revenue_allocations (
 id uuid primary key default gen_random_uuid(),
 ledger_entry_id uuid not null references public.commercial_ledger_entries(id) on delete restrict,
 campaign_id uuid references public.commercial_campaigns(id) on delete set null,
 beneficiary_type text not null check(beneficiary_type in ('platform','institution','competition','partner')),
 beneficiary_id text not null,amount_minor bigint not null check(amount_minor>=0),currency text not null,
 agreement_reference text,metadata jsonb not null default '{}'::jsonb,created_at timestamptz not null default now(),
 unique(ledger_entry_id,beneficiary_type,beneficiary_id)
);

create index platform_api_usage_rate_idx on public.platform_api_usage_events(api_key_id,occurred_at desc);
create index webhook_delivery_queue_idx on public.partner_webhook_deliveries(status,next_attempt_at,created_at);
create index observability_category_time_idx on public.network_observability_events(event_category,occurred_at desc);
create index campaign_scope_target_idx on public.commercial_campaign_scopes(scope_type,scope_id,campaign_id);

alter table public.platform_api_consumers enable row level security;
alter table public.platform_api_keys enable row level security;
alter table public.platform_api_usage_events enable row level security;
alter table public.partner_webhook_endpoints enable row level security;
alter table public.partner_webhook_deliveries enable row level security;
alter table public.public_embed_tokens enable row level security;
alter table public.network_observability_events enable row level security;
alter table public.commercial_campaign_scopes enable row level security;
alter table public.commercial_network_revenue_allocations enable row level security;

create policy api_consumer_owner_read on public.platform_api_consumers for select to authenticated using(contact_user_id=(select auth.uid()));
create policy api_keys_consumer_owner_read on public.platform_api_keys for select to authenticated using(exists(select 1 from public.platform_api_consumers c where c.id=consumer_id and c.contact_user_id=(select auth.uid())));
create policy api_usage_consumer_owner_read on public.platform_api_usage_events for select to authenticated using(exists(select 1 from public.platform_api_keys k join public.platform_api_consumers c on c.id=k.consumer_id where k.id=api_key_id and c.contact_user_id=(select auth.uid())));
create policy webhook_endpoint_consumer_owner on public.partner_webhook_endpoints for select to authenticated using(exists(select 1 from public.platform_api_consumers c where c.id=consumer_id and c.contact_user_id=(select auth.uid())));
create policy webhook_delivery_consumer_owner on public.partner_webhook_deliveries for select to authenticated using(exists(select 1 from public.partner_webhook_endpoints e join public.platform_api_consumers c on c.id=e.consumer_id where e.id=endpoint_id and c.contact_user_id=(select auth.uid())));
create policy embed_token_consumer_owner on public.public_embed_tokens for select to authenticated using(exists(select 1 from public.platform_api_consumers c where c.id=consumer_id and c.contact_user_id=(select auth.uid())));

grant select on public.platform_api_consumers,public.platform_api_keys,public.platform_api_usage_events,public.partner_webhook_endpoints,public.partner_webhook_deliveries,public.public_embed_tokens to authenticated;

create or replace function public.public_embed_data(p_widget_type text,p_scope jsonb default '{}'::jsonb,p_limit integer default 12)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
begin
 if p_widget_type='fixtures' then
   return public.public_network_schedule(coalesce((p_scope->>'date')::date,current_date),p_scope->>'sport_slug',p_scope->>'institution_slug',null,p_limit,0);
 elsif p_widget_type='results' then
   return public.public_network_results(p_scope->>'sport_slug',p_scope->>'institution_slug',null,null,p_limit,0);
 elsif p_widget_type='institution' then
   return public.public_institution_comparison(array[p_scope->>'institution_slug'],p_scope->>'session_code',p_scope->>'sport_slug');
 else
   raise exception 'Unsupported public widget type';
 end if;
end $$;
revoke all on function public.public_embed_data(text,jsonb,integer) from public;
grant execute on function public.public_embed_data(text,jsonb,integer) to anon,authenticated;

create or replace function public.queue_network_recalculation(p_source_type text,p_source_id text,p_source_revision text,p_steps jsonb)
returns uuid language plpgsql security invoker set search_path=pg_catalog,public as $$
declare v_id uuid; v_key text;
begin
 if (select auth.uid()) is null or not public.is_platform_admin() then raise exception 'Platform admin required'; end if;
 v_key:=encode(extensions.digest(p_source_type||':'||p_source_id||':'||p_source_revision,'sha256'),'hex');
 insert into public.network_recalculation_jobs(source_type,source_id,source_revision,pipeline_steps,idempotency_key)
 values(p_source_type,p_source_id,p_source_revision,p_steps,v_key) on conflict(idempotency_key) do update set updated_at=now()
 returning id into v_id;
 return v_id;
end $$;
revoke all on function public.queue_network_recalculation(text,text,text,jsonb) from public,anon;
grant execute on function public.queue_network_recalculation(text,text,text,jsonb) to authenticated;

comment on table public.platform_api_keys is 'Only key hashes and non-secret prefixes are stored. Raw API keys are never persisted.';
comment on table public.partner_webhook_deliveries is 'Idempotent outgoing webhook queue. Runtime signs payloads before delivery.';
comment on table public.commercial_network_revenue_allocations is 'Allocation layer referencing the Phase 5 authoritative commercial ledger.';
