-- Player Identity Cleanup V15.
alter table public.tournament_players add column if not exists sport_person_id uuid references public.sport_people(id) on delete set null;
create index if not exists idx_tournament_players_sport_person_id on public.tournament_players(sport_person_id);
update public.tournament_players tp set sport_person_id=pp.sport_person_id from public.player_profiles pp where tp.profile_id=pp.id and pp.sport_person_id is not null and tp.sport_person_id is distinct from pp.sport_person_id;
insert into public.sport_identity_links(entity_type,person_id,source_table,source_id,confidence,link_status,metadata)
select 'person',pp.sport_person_id,'player_profiles',pp.id,1,'verified',jsonb_build_object('method','canonical_profile_backfill') from public.player_profiles pp
where pp.sport_person_id is not null and not exists(select 1 from public.sport_identity_links l where l.source_table='player_profiles' and l.source_id=pp.id);
insert into public.sport_identity_links(entity_type,person_id,source_table,source_id,confidence,link_status,metadata)
select 'person',tp.sport_person_id,'tournament_players',tp.id,1,'verified',jsonb_build_object('method','profile_id_backfill','profile_id',tp.profile_id) from public.tournament_players tp
where tp.sport_person_id is not null and not exists(select 1 from public.sport_identity_links l where l.source_table='tournament_players' and l.source_id=tp.id);
create table if not exists public.sport_identity_review_queue(
 id uuid primary key default gen_random_uuid(),source_table text not null,source_id text not null,display_name text,tournament_id text,candidate_profile_id text,candidate_person_id uuid,reason text not null,confidence numeric,status text not null default 'pending',metadata jsonb not null default '{}'::jsonb,created_at timestamptz not null default now(),updated_at timestamptz not null default now(),unique(source_table,source_id,candidate_profile_id,reason));
create index if not exists idx_identity_review_status on public.sport_identity_review_queue(status,created_at desc);
alter table public.sport_identity_review_queue enable row level security;
drop policy if exists sport_identity_review_admin_read on public.sport_identity_review_queue;
create policy sport_identity_review_admin_read on public.sport_identity_review_queue for select to authenticated using (public.is_super_admin() or (tournament_id is not null and private.can_manage_tournament(tournament_id)));
create or replace function public.sync_tournament_player_identity() returns trigger language plpgsql security definer set search_path=public as $$declare v_person uuid;begin if new.profile_id is not null then select sport_person_id into v_person from public.player_profiles where id=new.profile_id;if v_person is not null then new.sport_person_id:=v_person;end if;end if;return new;end$$;
drop trigger if exists trg_sync_tournament_player_identity on public.tournament_players;
create trigger trg_sync_tournament_player_identity before insert or update of profile_id on public.tournament_players for each row execute function public.sync_tournament_player_identity();
