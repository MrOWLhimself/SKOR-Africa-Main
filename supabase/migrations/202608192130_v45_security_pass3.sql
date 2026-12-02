create table if not exists public.game_accreditation_entitlements(
 id uuid primary key default gen_random_uuid(),
 game_id uuid not null,
 accreditation_card_id uuid not null references public.game_accreditation_cards(id) on delete cascade,
 entitlement_type text not null,
 is_enabled boolean not null default true,
 usage_limit integer,
 usage_count integer not null default 0,
 valid_from timestamptz,
 valid_until timestamptz,
 metadata jsonb not null default '{}'::jsonb,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(accreditation_card_id,entitlement_type)
);
create index if not exists game_accreditation_entitlements_game_idx on public.game_accreditation_entitlements(game_id,entitlement_type,is_enabled);
alter table public.game_accreditation_entitlements enable row level security;
revoke all on public.game_accreditation_entitlements from anon,authenticated;
grant all on public.game_accreditation_entitlements to service_role;

create table if not exists public.match_result_revisions(
 id uuid primary key default gen_random_uuid(),
 match_id text not null,
 actor_user_id uuid,
 change_source text not null default 'database_trigger',
 old_record jsonb not null,
 new_record jsonb not null,
 reason text,
 created_at timestamptz not null default now()
);
create index if not exists match_result_revisions_match_idx on public.match_result_revisions(match_id,created_at desc);
alter table public.match_result_revisions enable row level security;
revoke all on public.match_result_revisions from anon,authenticated;
grant all on public.match_result_revisions to service_role;

create or replace function public.audit_match_result_revision() returns trigger
language plpgsql security definer set search_path=public as $$
begin
 if (to_jsonb(old) is distinct from to_jsonb(new)) then
  insert into public.match_result_revisions(match_id,old_record,new_record,change_source)
  values(new.id::text,to_jsonb(old),to_jsonb(new),'database_trigger');
 end if;
 return new;
end $$;
drop trigger if exists trg_audit_match_result_revision on public.matches;
create trigger trg_audit_match_result_revision after update on public.matches
for each row execute function public.audit_match_result_revision();

create index if not exists platform_security_events_created_idx on public.platform_security_events(created_at desc);
create index if not exists platform_security_events_severity_idx on public.platform_security_events(severity,created_at desc);
alter table public.platform_security_events enable row level security;
revoke all on public.platform_security_events from anon,authenticated;
grant all on public.platform_security_events to service_role;
