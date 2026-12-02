-- certificates_profile_gate (already applied to the live database)
-- v338b: certificates need a complete player profile (photo, date of birth, etc.). Held until the player completes it.

alter table public.certificate_templates add column if not exists kinds text[]; -- null = any kind
alter table public.certificate_templates add column if not exists show_photo boolean not null default true;
update public.certificate_templates set kinds = array['participation'] where id = '00000000-0000-4000-8000-00000000c001';
update public.certificate_templates set kinds = array['champion','runner_up','third_place','top_scorer','best_player','best_goalkeeper','best_young_player','fair_play','custom'], is_default = true
  where id = '00000000-0000-4000-8000-00000000c002';

alter table public.certificates drop constraint if exists certificates_status_check;
alter table public.certificates add constraint certificates_status_check check (status in ('issued','awaiting_profile','revoked'));
alter table public.certificates add column if not exists missing text[] not null default '{}';
alter table public.certificates add column if not exists released_at timestamptz;
drop index if exists public.certificates_one_per_kind;
create unique index certificates_one_per_kind on public.certificates(tournament_id, profile_id, kind) where status in ('issued','awaiting_profile');

-- IHFL 6: the approved designs. Classic for everyone who played, Modern for awards.
insert into public.certificate_templates (id, tournament_id, name, style, orientation, kinds, is_default, signatory_title, accent_color)
values
 ('00000000-0000-4000-8000-0000000016c1', 'f83b5470-8da8-4192-a4e1-da641a5fcd87', 'IHFL 6 Participation (Classic)', 'classic', 'landscape', array['participation'], true, 'Chairman, Organising Committee', '#0f3d2a'),
 ('00000000-0000-4000-8000-0000000016c2', 'f83b5470-8da8-4192-a4e1-da641a5fcd87', 'IHFL 6 Awards (Modern)', 'modern', 'landscape',
   array['champion','runner_up','third_place','top_scorer','best_player','best_goalkeeper','best_young_player','fair_play','custom'], true, 'Chairman, Organising Committee', '#c8f31d')
on conflict (id) do nothing;

-- What a player still needs before a certificate can be issued. Also used for the "complete your profile" checklist.
create or replace function private.player_readiness(p_profile text)
returns jsonb language sql stable security definer set search_path to '' as $$
  with p as (select pp.*, sp.date_of_birth dob, sp.gender from public.player_profiles pp left join public.sport_people sp on sp.id = pp.sport_person_id where pp.id = p_profile),
  req as (
    select k, label, ok from p, lateral (values
      ('account', 'Claim your player profile (sign in and claim it)', p.user_id is not null),
      ('photo', 'Upload a clear passport photograph', coalesce(p.photo_url,'') <> ''),
      ('full_name', 'Your full name (first name and surname)', array_length(regexp_split_to_array(trim(coalesce(p.full_name,'')), '\s+'), 1) >= 2),
      ('date_of_birth', 'Date of birth', p.dob is not null),
      ('gender', 'Gender', coalesce(p.gender,'') <> ''),
      ('position', 'Playing position', coalesce(p.primary_position,'') <> ''),
      ('nationality', 'Nationality', coalesce(p.nationality, p.nationality_country_code, '') <> '')
    ) v(k, label, ok)
  ),
  extra as (
    select k, label, ok from p, lateral (values
      ('preferred_foot', 'Preferred foot', coalesce(p.preferred_foot,'') <> ''),
      ('height', 'Height', p.height is not null),
      ('weight', 'Weight', p.weight is not null),
      ('jersey_number', 'Usual shirt number', p.jersey_number is not null),
      ('bio', 'Short bio', coalesce(p.bio,'') <> ''),
      ('video', 'Highlight video link', coalesce(p.youtube_url,'') <> ''),
      ('verified', 'Verified badge (ID check)', p.verification_status = 'verified')
    ) v(k, label, ok)
  )
  select jsonb_build_object(
    'found', exists(select 1 from p),
    'ready', coalesce((select bool_and(ok) from req), false),
    'missing', coalesce((select jsonb_agg(jsonb_build_object('key', k, 'label', label)) from req where not ok), '[]'),
    'missing_keys', coalesce((select array_agg(k) from req where not ok), '{}'),
    'recommended', coalesce((select jsonb_agg(jsonb_build_object('key', k, 'label', label)) from extra where not ok), '[]'),
    'percent', coalesce((select round(100.0 * (count(*) filter (where ok)) / count(*)) from (select ok from req union all select ok from extra) a), 0)
  );
$$;

create or replace function private.cert_notify(p_profile text, p_type text, p_title text, p_body text, p_url text, p_entity text)
returns void language sql security definer set search_path to '' as $$
  insert into public.app_notifications (user_id, type, title, body, action_url, entity_type, entity_id, metadata)
  select pp.user_id::uuid, p_type, p_title, p_body, p_url, 'certificate', p_entity, '{}'::jsonb
  from public.player_profiles pp where pp.id = p_profile and pp.user_id is not null
    and not exists (select 1 from public.app_notifications n where n.user_id = pp.user_id::uuid and n.type = p_type and n.entity_id = p_entity and n.created_at > now() - interval '3 days');
$$;

-- Issue: complete profiles get the certificate now; incomplete ones are held and the player is told what to add.
create or replace function public.skor_cert_issue(p jsonb)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare v_t text := p->>'tournament_id'; v_kind text := coalesce(nullif(p->>'kind',''),'participation'); v_tpl uuid := nullif(p->>'template_id','')::uuid;
  t public.tournaments%rowtype; ids text[]; c record; n_new int := 0; n_upd int := 0; n_held int := 0; v_honour text; rd jsonb; v_status text; v_id uuid; v_stats jsonb;
begin
  if not private.cert_can_manage(v_t) then raise exception 'Only the organiser can manage certificates'; end if;
  select * into t from public.tournaments where id = v_t;
  if v_tpl is not null and not exists (select 1 from public.certificate_templates where id = v_tpl and (tournament_id is null or tournament_id = v_t)) then raise exception 'Template not found'; end if;
  v_tpl := coalesce(v_tpl,
    (select id from public.certificate_templates where tournament_id = v_t and (kinds is null or v_kind = any(kinds)) order by is_default desc, created_at desc limit 1),
    (select id from public.certificate_templates where tournament_id is null and (kinds is null or v_kind = any(kinds)) order by is_default desc limit 1),
    '00000000-0000-4000-8000-00000000c001');
  if jsonb_typeof(p->'profile_ids') = 'array' and jsonb_array_length(p->'profile_ids') > 0 then
    select array_agg(x) into ids from jsonb_array_elements_text(p->'profile_ids') x;
  elsif v_kind = 'participation' then
    select array_agg(profile_id) into ids from private.cert_players(v_t);
  else raise exception 'Choose the player(s) for this award';
  end if;
  if v_kind = 'custom' and coalesce(trim(p->>'honour'),'') = '' then raise exception 'Write the award name'; end if;
  for c in select * from private.cert_players(v_t) where profile_id = any(ids) loop
    v_honour := coalesce(nullif(trim(p->>'honour'),''), case v_kind
      when 'champion' then 'Champions' when 'runner_up' then 'Runners-up' when 'third_place' then 'Third place'
      when 'top_scorer' then 'Top Scorer — ' || c.goals || ' goal' || case when c.goals = 1 then '' else 's' end
      when 'best_player' then 'Player of the Tournament' when 'best_goalkeeper' then 'Best Goalkeeper' when 'best_young_player' then 'Best Young Player'
      when 'fair_play' then 'Fair Play Award' else null end);
    v_stats := jsonb_build_object('apps', c.apps, 'starts', c.starts, 'goals', c.goals, 'assists', c.assists, 'minutes', c.minutes, 'motm', c.motm, 'clean_sheets', c.clean_sheets);
    rd := private.player_readiness(c.profile_id);
    v_status := case when (rd->>'ready')::boolean then 'issued' else 'awaiting_profile' end;
    select id into v_id from public.certificates where tournament_id = v_t and profile_id = c.profile_id and kind = v_kind and status in ('issued','awaiting_profile');
    if v_id is not null then
      update public.certificates set template_id = v_tpl, honour = v_honour, player_name = c.player_name, team_id = c.team_id, team_name = c.team_name,
        competition_name = t.name, organiser_name = t.organizer_name, stats = v_stats, updated_at = now(),
        missing = array(select jsonb_array_elements_text(rd->'missing_keys')),
        status = case when status = 'issued' then 'issued' else v_status end,
        released_at = case when status = 'awaiting_profile' and v_status = 'issued' then now() else released_at end
      where id = v_id;
      n_upd := n_upd + 1;
    else
      insert into public.certificates (code, tournament_id, template_id, profile_id, team_id, kind, honour, player_name, team_name, competition_name, season_label, organiser_name, stats, issued_by, status, missing, released_at)
      values (private.cert_code(), v_t, v_tpl, c.profile_id, c.team_id, v_kind, v_honour, c.player_name, c.team_name, t.name,
        coalesce(to_char(t.start_date,'YYYY'), to_char(t.created_at,'YYYY')), t.organizer_name, v_stats, auth.uid(), v_status,
        array(select jsonb_array_elements_text(rd->'missing_keys')), case when v_status = 'issued' then now() end)
      returning id into v_id;
      if v_status = 'issued' then n_new := n_new + 1; else n_held := n_held + 1; end if;
    end if;
    if v_status = 'issued' then
      perform private.cert_notify(c.profile_id, 'certificate_ready', 'Your certificate is ready', 'Your ' || t.name || ' certificate is ready to download and share.', '/certificates', v_id::text);
    else
      perform private.cert_notify(c.profile_id, 'certificate_needs_profile', 'Complete your profile to get your certificate',
        'Your ' || t.name || ' certificate is waiting. Add: ' || (select string_agg(m->>'label', ', ') from jsonb_array_elements(rd->'missing') m) || '.', '/profile/complete', v_id::text);
    end if;
  end loop;
  return jsonb_build_object('issued', n_new, 'held_for_profile', n_held, 'refreshed', n_upd);
end $$;

-- Release held certificates as soon as the player's profile is complete.
create or replace function private.cert_release_for_profile(p_profile text)
returns int language plpgsql security definer set search_path to '' as $$
declare rd jsonb; n int := 0; r record;
begin
  if not exists (select 1 from public.certificates where profile_id = p_profile and status = 'awaiting_profile') then return 0; end if;
  rd := private.player_readiness(p_profile);
  if (rd->>'ready')::boolean then
    for r in update public.certificates set status = 'issued', missing = '{}', released_at = now(), updated_at = now()
             where profile_id = p_profile and status = 'awaiting_profile' returning id, competition_name loop
      n := n + 1;
      perform private.cert_notify(p_profile, 'certificate_ready', 'Your certificate is ready', 'Thanks for completing your profile. Your ' || r.competition_name || ' certificate is ready.', '/certificates', r.id::text);
    end loop;
  else
    update public.certificates set missing = array(select jsonb_array_elements_text(rd->'missing_keys')), updated_at = now()
     where profile_id = p_profile and status = 'awaiting_profile';
  end if;
  return n;
end $$;

create or replace function private.cert_profile_changed() returns trigger language plpgsql security definer set search_path to '' as $$
begin
  if tg_table_name = 'player_profiles' then perform private.cert_release_for_profile(new.id);
  else perform private.cert_release_for_profile(pp.id) from public.player_profiles pp where pp.sport_person_id = new.id;
  end if;
  return new;
end $$;
drop trigger if exists trg_cert_release_profile on public.player_profiles;
create trigger trg_cert_release_profile after update of photo_url, full_name, primary_position, nationality, nationality_country_code, user_id, sport_person_id on public.player_profiles
  for each row execute function private.cert_profile_changed();
drop trigger if exists trg_cert_release_person on public.sport_people;
create trigger trg_cert_release_person after update of date_of_birth, gender on public.sport_people
  for each row execute function private.cert_profile_changed();

-- Player: their checklist and their certificates (including ones waiting for the profile).
create or replace function public.skor_my_profile_checklist()
returns jsonb language sql stable security definer set search_path to '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('profile_id', pp.id, 'name', pp.full_name, 'slug', pp.public_slug, 'photo', pp.photo_url,
     'date_of_birth', sp.date_of_birth, 'gender', sp.gender, 'dob_locked', pp.verification_status = 'verified',
     'readiness', private.player_readiness(pp.id),
     'certificates', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'code', case when c.status = 'issued' then c.code end, 'status', c.status, 'kind', c.kind,
        'honour', c.honour, 'competition', c.competition_name, 'season', c.season_label, 'missing', c.missing) order by c.issued_at desc)
        from public.certificates c where c.profile_id = pp.id and c.status in ('issued','awaiting_profile')), '[]'))), '[]')
  from public.player_profiles pp left join public.sport_people sp on sp.id = pp.sport_person_id
  where pp.user_id = auth.uid()::text and pp.public_slug not like '%-merged-%';
$$;

-- Player: set the details that live on their SKOR identity (date of birth, gender). Locked once ID-verified.
create or replace function public.skor_update_my_identity(p_profile text, p_date_of_birth date, p_gender text)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare pp public.player_profiles%rowtype;
begin
  select * into pp from public.player_profiles where id = p_profile;
  if not found or pp.user_id is distinct from auth.uid()::text then raise exception 'You can only update your own profile'; end if;
  if pp.sport_person_id is null then raise exception 'Profile has no identity record; contact support'; end if;
  if p_date_of_birth is not null and (p_date_of_birth > current_date - interval '5 years' or p_date_of_birth < date '1940-01-01') then raise exception 'Check the date of birth'; end if;
  if p_gender is not null and p_gender not in ('male','female') then raise exception 'Choose male or female'; end if;
  if pp.verification_status = 'verified' and p_date_of_birth is not null and exists (select 1 from public.sport_people where id = pp.sport_person_id and date_of_birth is not null and date_of_birth <> p_date_of_birth) then
    raise exception 'Your date of birth was confirmed by ID check and cannot be changed';
  end if;
  update public.sport_people set date_of_birth = coalesce(p_date_of_birth, date_of_birth), gender = coalesce(p_gender, gender), updated_at = now() where id = pp.sport_person_id;
  update public.player_profiles set age = extract(year from age(current_date, coalesce(p_date_of_birth, (select date_of_birth from public.sport_people where id = pp.sport_person_id))))::int, updated_at = now() where id = p_profile;
  return private.player_readiness(p_profile);
end $$;

-- Public verify: held certificates are not shown.
create or replace function public.skor_cert_verify(p_code text)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare r public.certificates%rowtype;
begin
  select * into r from public.certificates where code = upper(trim(p_code));
  if not found or r.status = 'awaiting_profile' then return jsonb_build_object('found', false); end if;
  update public.certificates set views = views + 1 where id = r.id;
  return jsonb_build_object('found', true) || private.cert_payload(r);
end $$;

-- Organiser overview: also say who is waiting and what they are missing.
create or replace function public.skor_cert_overview(p_tournament text)
returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare t public.tournaments%rowtype; top int;
begin
  if not private.cert_can_manage(p_tournament) then raise exception 'Only the organiser can manage certificates'; end if;
  select * into t from public.tournaments where id = p_tournament;
  if not found then raise exception 'Competition not found'; end if;
  select max(goals) into top from private.cert_players(p_tournament);
  return jsonb_build_object(
    'competition', jsonb_build_object('id', t.id, 'name', t.name, 'slug', t.slug, 'logo_url', t.logo_url, 'organiser', t.organizer_name, 'status', t.status,
       'champion', t.champion_team_name, 'runner_up', t.runner_up_team_name, 'third_place', t.third_place_team_name,
       'season', coalesce(to_char(t.start_date,'YYYY'), to_char(t.created_at,'YYYY'))),
    'players', coalesce((select jsonb_agg(jsonb_build_object('profile_id', c.profile_id, 'name', c.player_name, 'photo', c.photo_url, 'claimed', c.claimed,
        'team_id', c.team_id, 'team', c.team_name, 'apps', c.apps, 'goals', c.goals, 'assists', c.assists, 'minutes', c.minutes, 'motm', c.motm, 'clean_sheets', c.clean_sheets,
        'top_scorer', top > 0 and c.goals = top, 'readiness', private.player_readiness(c.profile_id),
        'certificates', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'kind', x.kind, 'code', x.code, 'honour', x.honour, 'status', x.status, 'missing', x.missing))
           from public.certificates x where x.tournament_id = p_tournament and x.profile_id = c.profile_id and x.status in ('issued','awaiting_profile')), '[]'))
        order by c.team_name, c.player_name) from private.cert_players(p_tournament) c), '[]'),
    'templates', coalesce((select jsonb_agg(to_jsonb(ct) order by ct.tournament_id nulls first, ct.created_at) from public.certificate_templates ct where ct.tournament_id is null or ct.tournament_id = p_tournament), '[]'),
    'issued_count', (select count(*) from public.certificates where tournament_id = p_tournament and status = 'issued'),
    'held_count', (select count(*) from public.certificates where tournament_id = p_tournament and status = 'awaiting_profile')
  );
end $$;

-- Organiser: remind players whose certificates are held.
create or replace function public.skor_cert_remind(p_tournament text)
returns int language plpgsql security definer set search_path to '' as $$
declare r record; n int := 0; rd jsonb;
begin
  if not private.cert_can_manage(p_tournament) then raise exception 'Only the organiser can manage certificates'; end if;
  for r in select id, profile_id, competition_name from public.certificates where tournament_id = p_tournament and status = 'awaiting_profile' loop
    rd := private.player_readiness(r.profile_id);
    perform private.cert_notify(r.profile_id, 'certificate_needs_profile', 'Complete your profile to get your certificate',
      'Your ' || r.competition_name || ' certificate is waiting. Add: ' || (select string_agg(m->>'label', ', ') from jsonb_array_elements(rd->'missing') m) || '.', '/profile/complete', r.id::text);
    n := n + 1;
  end loop;
  return n;
end $$;

revoke all on function private.player_readiness(text), private.cert_notify(text,text,text,text,text,text), private.cert_release_for_profile(text), private.cert_profile_changed() from public, anon, authenticated;
revoke all on function public.skor_my_profile_checklist(), public.skor_update_my_identity(text, date, text), public.skor_cert_remind(text) from public, anon;
grant execute on function public.skor_my_profile_checklist(), public.skor_update_my_identity(text, date, text), public.skor_cert_remind(text) to authenticated;;
