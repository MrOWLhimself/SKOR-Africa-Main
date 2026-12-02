-- Shared lineup storage, scoped submission workflow and explicit Games identities.
alter table public.players add column if not exists sport_person_id uuid references public.sport_people(id);
create unique index if not exists players_sport_person_uq on public.players(sport_person_id) where sport_person_id is not null;
alter table public.match_lineups add column if not exists waug_athlete_id uuid references public.game_athletes(id);
create unique index waug_lineup_athlete_uq on public.match_lineups(match_id,waug_athlete_id) where waug_athlete_id is not null;
create table public.waug_lineup_submissions (
 match_id text not null references public.matches(id) on delete cascade,
 institution_id uuid not null references public.game_institutions(id),
 state text not null default 'draft' check(state in ('draft','submitted')),
 revision integer not null default 0,
 submitted_by uuid references auth.users(id),submitted_at timestamptz,
 updated_at timestamptz not null default now(),primary key(match_id,institution_id)
);
alter table public.waug_lineup_submissions enable row level security;
revoke all on public.waug_lineup_submissions from public,anon,authenticated;

create function private.waug_lineup_readable(p_match text,p_institution uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.matches m join public.game_events e on e.id=m.waug_event_id
 where m.id=p_match and private.waug_match_readable(e.id) and
 (private.waug_can(e.game_id,'view',e.sport_id) or exists(select 1 from public.waug_lineup_submissions s
 where s.match_id=m.id and s.institution_id=p_institution and s.state='submitted')));
$$;
create policy waug_lineup_public_boundary on public.match_lineups as restrictive for select to anon,authenticated
using (not exists(select 1 from public.matches m where m.id=match_id and m.waug_event_id is not null)
 or private.waug_lineup_readable(match_id,(select case when m.home_team_id=team_id then m.waug_home_institution_id when m.away_team_id=team_id then m.waug_away_institution_id end from public.matches m where m.id=match_id)));

create function private.waug_lineup_write_guard() returns trigger language plpgsql security definer set search_path='' as $$
declare j jsonb; protected boolean; begin
 j:=case when tg_op='DELETE' then to_jsonb(old) else to_jsonb(new) end;
 select exists(select 1 from public.matches where id=j->>'match_id' and waug_event_id is not null) into protected;
 if tg_op='UPDATE' then protected:=protected or exists(select 1 from public.matches where id=old.match_id and waug_event_id is not null); end if;
 if protected and coalesce(current_setting('skor.waug_lineup_operation',true),'')<>'enabled' then raise exception 'Use the WAUG lineup submission workflow' using errcode='42501';end if;
 if not protected and j->>'waug_athlete_id' is not null then raise exception 'Games athlete requires a WAUG fixture';end if;
 if tg_op='DELETE' then return old; else return new; end if;
end $$;
create trigger zz_waug_lineup_write_guard before insert or update or delete on public.match_lineups for each row execute function private.waug_lineup_write_guard();

create function public.waug_lineup_context_v1(p_match text,p_operations boolean default false,p_institution uuid default null,p_search text default '',p_offset integer default 0)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare m public.matches%rowtype; e public.game_events%rowtype; operator boolean; outdata jsonb; begin
 select * into m from public.matches where id=p_match and waug_event_id is not null;
 select * into e from public.game_events where id=m.waug_event_id;
 if e.id is null or not private.waug_match_readable(e.id) then raise exception 'Fixture unavailable' using errcode='42501';end if;
 operator:=p_operations and private.waug_can(e.game_id,'view',e.sport_id);
 outdata:=jsonb_build_object('can_write',operator and private.waug_can(e.game_id,'result',e.sport_id) and e.status in ('scheduled','upcoming','delayed','postponed') and e.verification_status in ('draft','corrected'),
 'sides',coalesce((select jsonb_agg(jsonb_build_object('id',i.id,'name',i.name,'state',coalesce(s.state,'draft'),'revision',coalesce(s.revision,0))) from public.game_institutions i left join public.waug_lineup_submissions s on s.match_id=m.id and s.institution_id=i.id where i.id in (e.home_institution_id,e.away_institution_id)),'[]'),
 'rows',coalesce((select jsonb_agg(jsonb_build_object('athlete_id',l.waug_athlete_id,'player_id',l.player_id,'institution_id',case when l.team_id=m.home_team_id then e.home_institution_id else e.away_institution_id end,'player_name',l.player_name,'jersey_number',l.jersey_number,'position',l.position,'is_starter',l.is_starter,'is_captain',l.is_captain) order by l.team_id,l.is_starter desc,l.jersey_number,l.player_name) from public.match_lineups l where l.match_id=m.id and (operator or exists(select 1 from public.waug_lineup_submissions s where s.match_id=m.id and s.institution_id=case when l.team_id=m.home_team_id then e.home_institution_id else e.away_institution_id end and s.state='submitted'))),'[]'));
 if operator and p_institution in (e.home_institution_id,e.away_institution_id) then
 outdata:=outdata||jsonb_build_object('candidates',coalesce((select jsonb_agg(to_jsonb(q)) from (select a.id,a.full_name,a.institution_id from public.game_athletes a where a.game_id=e.game_id and a.institution_id=p_institution and a.registration_status='approved' and exists(select 1 from public.game_athlete_sport_entries t where t.athlete_id=a.id and t.sport_id=e.sport_id and t.institution_id=a.institution_id and t.status in ('registered','approved','confirmed')) and a.full_name ilike '%'||left(coalesce(p_search,''),100)||'%' order by a.full_name,a.id limit 50 offset greatest(0,least(coalesce(p_offset,0),100000)))q),'[]'));
 end if;
 return outdata;
end $$;

create function public.waug_save_lineup_v1(p_match text,p_institution uuid,p_rows jsonb,p_submit boolean default false,p_revision integer default 0)
returns jsonb language plpgsql security definer set search_path='' as $$
declare m public.matches%rowtype;e public.game_events%rowtype;s public.waug_lineup_submissions%rowtype;a public.game_athletes%rowtype;t public.tournaments%rowtype;x jsonb;tid text;pid text;prof text;beforedata jsonb;prior text;num integer; begin
 select * into m from public.matches where id=p_match and waug_event_id is not null;
 select * into e from public.game_events where id=m.waug_event_id for update;
 if e.id is null or not private.waug_can(e.game_id,'result',e.sport_id) then raise exception 'Lineup permission required' using errcode='42501';end if;
 if p_institution is null or (p_institution is distinct from e.home_institution_id and p_institution is distinct from e.away_institution_id) then raise exception 'Institution is not an opponent';end if;
 if e.status not in ('scheduled','upcoming','delayed','postponed') or e.verification_status not in ('draft','corrected') then raise exception 'Lineups are locked once play starts';end if;
 if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows)>100 then raise exception 'Provide a lineup with at most 100 athletes';end if;
 if exists(select 1 from jsonb_array_elements(p_rows) r group by r->>'athlete_id' having count(*)>1) then raise exception 'Duplicate athlete in lineup';end if;
 if exists(select 1 from jsonb_array_elements(p_rows) r where r->>'jersey_number' is not null group by (r->>'jersey_number')::integer having count(*)>1) then raise exception 'Duplicate shirt number';end if;
 if (select count(*) from jsonb_array_elements(p_rows) r where coalesce((r->>'is_captain')::boolean,false))>1 then raise exception 'Select one captain';end if;
 select * into t from public.tournaments where id=m.tournament_id;
 if p_submit then
 select count(*) into num from jsonb_array_elements(p_rows) r where coalesce((r->>'is_starter')::boolean,false);
 if num<>coalesce(t.min_players_per_team,1) then raise exception 'This sport requires % starters',coalesce(t.min_players_per_team,1);end if;
 if jsonb_array_length(p_rows)>coalesce(t.max_players_per_team,100) then raise exception 'Roster exceeds programme limit';end if;
 end if;
 insert into public.waug_lineup_submissions(match_id,institution_id) values(m.id,p_institution) on conflict do nothing;
 select * into s from public.waug_lineup_submissions where match_id=m.id and institution_id=p_institution for update;
 if s.revision is distinct from p_revision then raise exception 'Lineup changed. Reload before saving' using errcode='40001';end if;
 tid:=case when e.home_institution_id=p_institution then m.home_team_id else m.away_team_id end;
 select coalesce(jsonb_agg(to_jsonb(l)),'[]') into beforedata from public.match_lineups l where l.match_id=m.id and l.team_id=tid;
 prior:=current_setting('skor.waug_lineup_operation',true);perform set_config('skor.waug_lineup_operation','enabled',true);
 delete from public.match_lineups where match_id=m.id and team_id=tid;
 for x in select value from jsonb_array_elements(p_rows) loop
 select * into a from public.game_athletes where id=(x->>'athlete_id')::uuid and game_id=e.game_id and institution_id=p_institution and registration_status='approved';
 if not found or a.sport_person_id is null or not exists(select 1 from public.game_athlete_sport_entries where athlete_id=a.id and sport_id=e.sport_id and institution_id=p_institution and status in ('registered','approved','confirmed')) then raise exception 'Athlete must have an approved Games registration and active entry in this sport';end if;
 if exists(select 1 from public.sport_people where id=a.sport_person_id and merged_into_id is not null) then raise exception 'Resolve the merged athlete identity before submitting';end if;
 if nullif(x->>'jersey_number','') is not null and ((x->>'jersey_number')::integer<0 or (x->>'jersey_number')::integer>999) then raise exception 'Invalid shirt number';end if;
 select id into prof from public.player_profiles where sport_person_id=a.sport_person_id order by created_at,id limit 1;
 select id into pid from public.players where sport_person_id=a.sport_person_id or (prof is not null and profile_id=prof) order by case when sport_person_id=a.sport_person_id then 0 else 1 end,created_at,id limit 1;
 if pid is null then
 pid:=gen_random_uuid()::text;insert into public.players(id,display_name,photo_url,profile_id,sport_person_id) values(pid,a.full_name,a.photo_url,prof,a.sport_person_id);
 elsif not exists(select 1 from public.players where id=pid and sport_person_id=a.sport_person_id) then
 update public.players set sport_person_id=a.sport_person_id where id=pid and sport_person_id is null;
 if not found then raise exception 'Player identity conflict requires review';end if;
 end if;
 insert into public.match_lineups(id,match_id,team_id,player_id,player_name,jersey_number,position,is_starter,is_captain,waug_athlete_id)
 values(gen_random_uuid()::text,m.id,tid,pid,a.full_name,nullif(x->>'jersey_number','')::integer,left(coalesce(x->>'position',''),50),coalesce((x->>'is_starter')::boolean,false),coalesce((x->>'is_captain')::boolean,false),a.id);
 end loop;
 update public.waug_lineup_submissions set state=case when p_submit then 'submitted' else 'draft' end,revision=revision+1,submitted_by=case when p_submit then auth.uid() else null end,submitted_at=case when p_submit then now() else null end,updated_at=now() where match_id=m.id and institution_id=p_institution returning * into s;
 perform private.waug_audit(e.game_id,'lineup',e.id,case when p_submit then 'submit_lineup' else 'save_lineup' end,beforedata,jsonb_build_object('institution_id',p_institution,'rows',p_rows,'revision',s.revision),null);
 perform set_config('skor.waug_lineup_operation',coalesce(prior,''),true);
 return jsonb_build_object('state',s.state,'revision',s.revision);
end $$;
revoke all on function private.waug_lineup_write_guard() from public;
revoke all on function private.waug_lineup_readable(text,uuid) from public;
grant execute on function private.waug_lineup_readable(text,uuid) to anon,authenticated;
revoke all on function public.waug_lineup_context_v1(text,boolean,uuid,text,integer) from public;
grant execute on function public.waug_lineup_context_v1(text,boolean,uuid,text,integer) to anon,authenticated;
revoke all on function public.waug_save_lineup_v1(text,uuid,jsonb,boolean,integer) from public;
grant execute on function public.waug_save_lineup_v1(text,uuid,jsonb,boolean,integer) to authenticated;
