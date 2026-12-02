-- certificates_coaches_referees (already applied to the live database)
-- Certificates for coaches and referees, alongside players.

alter table public.certificates add column if not exists recipient_type text not null default 'player';
alter table public.certificates drop constraint if exists certificates_recipient_type_check;
alter table public.certificates add constraint certificates_recipient_type_check check (recipient_type in ('player','coach','referee'));
alter table public.certificates drop constraint if exists certificates_kind_check;
alter table public.certificates add constraint certificates_kind_check check (kind in ('participation','champion','runner_up','third_place','top_scorer','best_player','best_goalkeeper','best_young_player','fair_play','custom',
  'coach_recognition','coach_of_tournament','official_service','referee_of_tournament'));
drop index if exists public.certificates_one_per_kind;
create unique index certificates_one_per_kind on public.certificates(tournament_id, recipient_type, profile_id, kind) where status in ('issued','awaiting_profile');

-- Templates: participation-style design also used for coach recognition and referee service; award design for the two awards.
update public.certificate_templates set kinds = kinds || array['coach_recognition','official_service']
 where (id in ('00000000-0000-4000-8000-00000000c001','00000000-0000-4000-8000-0000000016c1')) and not ('coach_recognition' = any(kinds));
update public.certificate_templates set kinds = kinds || array['coach_of_tournament','referee_of_tournament']
 where (id in ('00000000-0000-4000-8000-00000000c002','00000000-0000-4000-8000-0000000016c2')) and not ('coach_of_tournament' = any(kinds));

-- Referees who handled completed matches (assignment records and the referee name on the match sheet both count).
create or replace function private.cert_referees(p_tournament text)
returns table(profile_id text, person_name text, photo_url text, claimed boolean, matches int, finals int, biggest text)
language sql stable security definer set search_path to '' as $$
  with done as (select m.id, m.round_name, m.referee_name from public.matches m
                where m.tournament_id = p_tournament and lower(coalesce(m.status,'')) in ('completed','ft','full_time','finished','final') and coalesce(m.publication_status,'') <> 'CORRECTION_REQUIRED'),
  refs as (select rp.id, rp.full_name, rp.photo_url, rp.user_id from public.referee_profiles rp
           where rp.id in (select a.referee_profile_id from public.public_referee_assignments a where a.tournament_id = p_tournament)
              or rp.id in (select tr.referee_profile_id from public.tournament_referees tr where tr.tournament_id = p_tournament and tr.status = 'active')),
  hit as (select r.id rid, d.id mid, d.round_name from refs r join done d on d.id in (select a.match_id from public.public_referee_assignments a where a.referee_profile_id = r.id)
          union select r.id, d.id, d.round_name from refs r join done d on lower(regexp_replace(trim(d.referee_name),'\s+',' ','g')) = lower(regexp_replace(trim(r.full_name),'\s+',' ','g')))
  select r.id, r.full_name, r.photo_url, r.user_id is not null, count(distinct h.mid)::int,
    count(distinct h.mid) filter (where h.round_name ilike 'final%' or h.round_name ilike 'third%')::int,
    (array_agg(h.round_name order by case when h.round_name ilike 'final%' then 1 when h.round_name ilike 'semi%' then 2 when h.round_name ilike 'quarter%' then 3 when h.round_name ilike 'play%' then 4 else 9 end))[1]
  from refs r join hit h on h.rid = r.id group by r.id, r.full_name, r.photo_url, r.user_id;
$$;

-- Coaches approved for a team in the competition, with how far the team went.
create or replace function private.cert_coaches(p_tournament text)
returns table(profile_id text, person_name text, photo_url text, claimed boolean, team_id text, team_name text, role text, played int, won int, drawn int, lost int, finish text)
language sql stable security definer set search_path to '' as $$
  select cp.id, cp.display_name, cp.photo_url, cp.user_id is not null, l.team_id, t.name, coalesce(l.role,'Head coach'),
    coalesce(s.played,0), coalesce(s.won,0), coalesce(s.drawn,0), coalesce(s.lost,0),
    case when tr.champion_team_name is not null and lower(trim(tr.champion_team_name)) = lower(trim(t.name)) then 'Champions'
         when tr.runner_up_team_name is not null and lower(trim(tr.runner_up_team_name)) = lower(trim(t.name)) then 'Runners-up'
         when tr.third_place_team_name is not null and lower(trim(tr.third_place_team_name)) = lower(trim(t.name)) then 'Third place' else null end
  from public.coach_team_links l join public.coach_profiles cp on cp.id = l.coach_id join public.teams t on t.id = l.team_id
  join public.tournaments tr on tr.id = l.tournament_id
  left join lateral (select sum(played)::int played, sum(won)::int won, sum(drawn)::int drawn, sum(lost)::int lost from public.standings x where x.tournament_id = p_tournament and x.team_id = t.id) s on true
  where l.tournament_id = p_tournament and lower(coalesce(l.status,'')) in ('approved','active');
$$;

-- What a coach or referee still needs before their certificate is released.
create or replace function private.official_readiness(p_type text, p_id text)
returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare uid text; nm text; ph text; tel text; req jsonb := '[]';
begin
  if p_type = 'referee' then
    select user_id, full_name, photo_url, coalesce(nullif(phone,''), nullif(whatsapp,'')) into uid, nm, ph, tel from public.referee_profiles where id = p_id;
  else
    select user_id::text, display_name, photo_url, null into uid, nm, ph, tel from public.coach_profiles where id = p_id;
  end if;
  if uid is null then req := req || jsonb_build_object('key','account','label','Sign in and claim your ' || p_type || ' profile'); end if;
  if coalesce(ph,'') = '' then req := req || jsonb_build_object('key','photo','label','Upload a clear passport photograph'); end if;
  if coalesce(array_length(regexp_split_to_array(trim(coalesce(nm,'')), '\s+'), 1), 0) < 2 then req := req || jsonb_build_object('key','full_name','label','Your full name (first name and surname)'); end if;
  if p_type = 'referee' and coalesce(tel,'') = '' then req := req || jsonb_build_object('key','phone','label','Phone number (kept private)'); end if;
  return jsonb_build_object('ready', jsonb_array_length(req) = 0, 'missing', req, 'missing_keys', coalesce((select array_agg(x->>'key') from jsonb_array_elements(req) x), '{}'), 'user_id', uid);
end $$;

-- Notes for coaches and referees.
create or replace function private.cert_note_staff(c public.certificates)
returns text language plpgsql stable set search_path to '' as $$
declare fn text := initcap(split_part(trim(c.player_name), ' ', 1)); team text := coalesce(nullif(trim(c.team_name),''),'your team'); comp text := c.competition_name; body text;
  org text := coalesce(nullif(trim(c.organiser_name),''), 'The ' || c.competition_name || ' family');
begin
  body := case c.kind
    when 'coach_recognition' then
      E'Every player on ' || team || E' had someone who believed in them before they believed in themselves.\n\nThat was you.\n\nYou gave up your evenings, carried the weight of every result and still found the right words when heads went down. In the ' || comp ||
      E' your players grew, not just as footballers but as young men and women. That is the kind of win no table can show.\n\nThank you for leading them. They will remember it long after they stop playing.'
    when 'coach_of_tournament' then
      E'Out of every coach in the ' || comp || E', this honour was given to you.\n\nIt is a reflection of the plans you drew, the hard conversations you had and the belief you built in ' || team ||
      E'. Great teams do not happen by accident. They happen because someone like you refuses to settle.\n\nTake a moment to enjoy this. You earned it.'
    when 'referee_of_tournament' then
      E'Of all the officials in the ' || comp || E', this honour was given to you.\n\nYou took the hardest job on the pitch and did it with fairness, courage and calm. Players trusted your decisions because you earned that trust, match after match.\n\nThe game is better because of referees like you.'
    else
      E'Football only works when someone is brave enough to stand in the middle and make the call.\n\nIn the ' || comp ||
      E', that someone was you. You ran every minute, made decisions in a split second and kept the game fair for everyone, often without a single thank you.\n\nSo here it is, in writing: thank you. The game owes you more respect than it usually shows.' end;
  return 'Dear ' || fn || E',\n\n' || body || E'\n\nWith gratitude,\n' || org || E' & SKOR Africa';
end $$;

create or replace function private.cert_fill_note() returns trigger language plpgsql security definer set search_path to '' as $$
declare tpl public.certificate_templates%rowtype; branded boolean;
begin
  select * into tpl from public.certificate_templates where id = new.template_id;
  branded := coalesce(tpl.show_skor_branding, true) or not private.cert_white_label_allowed(new.tournament_id);
  if coalesce(new.recipient_type,'player') <> 'player' and coalesce(trim(tpl.message),'') = '' then
    new.note := private.cert_note_staff(new);
    if nullif(trim(tpl.sign_off),'') is not null then new.note := regexp_replace(new.note, E'With gratitude,\\n.*$', trim(tpl.sign_off) || case when branded then E'\n& SKOR Africa' else '' end);
    elsif not branded then new.note := replace(new.note, ' & SKOR Africa', ''); end if;
    return new;
  end if;
  new.note := private.cert_note(new, tpl.message);
  if coalesce(trim(tpl.message),'') <> '' then
    new.note := 'Dear ' || initcap(split_part(trim(new.player_name), ' ', 1)) || E',\n\n' || new.note || E'\n\n'
      || coalesce(nullif(trim(tpl.sign_off),''), 'With pride,' || E'\n' || coalesce(nullif(trim(new.organiser_name),''), 'The ' || new.competition_name || ' family'))
      || case when branded then E'\n& SKOR Africa' else '' end;
  elsif nullif(trim(tpl.sign_off),'') is not null then
    new.note := regexp_replace(new.note, E'\\n\\nWith pride,\\n.*?(\\n\\nP\\.S\\.)', E'\n\n' || replace(trim(tpl.sign_off), '\', '\\') || case when branded then E'\n& SKOR Africa' else '' end || E'\\1');
  elsif not branded then new.note := replace(new.note, ' & SKOR Africa', '');
  end if;
  return new;
end $$;

-- Who to notify for a certificate.
create or replace function private.cert_recipient_user(p_type text, p_id text) returns uuid language sql stable security definer set search_path to '' as $$
  select case p_type when 'referee' then (select nullif(user_id,'')::uuid from public.referee_profiles where id = p_id)
                     when 'coach' then (select user_id from public.coach_profiles where id = p_id)
                     else (select nullif(user_id,'')::uuid from public.player_profiles where id = p_id) end;
$$;

create or replace function private.cert_notify_any(p_type text, p_id text, p_ntype text, p_title text, p_body text, p_url text, p_entity text)
returns void language sql security definer set search_path to '' as $$
  insert into public.app_notifications (user_id, type, title, body, action_url, entity_type, entity_id, metadata)
  select u, p_ntype, p_title, p_body, p_url, 'certificate', p_entity, '{}'::jsonb from (select private.cert_recipient_user(p_type, p_id) u) x
  where u is not null and not exists (select 1 from public.app_notifications n where n.user_id = x.u and n.type = p_ntype and n.entity_id = p_entity and n.created_at > now() - interval '3 days');
$$;

-- Organiser: issue coach / referee certificates. p = {tournament_id, recipient:'coach'|'referee', kind, profile_ids:[...], template_id}
create or replace function public.skor_cert_issue_staff(p jsonb)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare v_t text := p->>'tournament_id'; v_rt text := coalesce(p->>'recipient','referee'); v_kind text; v_tpl uuid := nullif(p->>'template_id','')::uuid;
  t public.tournaments%rowtype; ids text[]; r record; rd jsonb; v_status text; v_id uuid; n_new int := 0; n_held int := 0; n_upd int := 0; v_honour text; v_stats jsonb;
begin
  if not private.cert_can_manage(v_t) then raise exception 'Only the organiser can manage certificates'; end if;
  if v_rt not in ('coach','referee') then raise exception 'Choose coach or referee'; end if;
  v_kind := coalesce(nullif(p->>'kind',''), case v_rt when 'coach' then 'coach_recognition' else 'official_service' end);
  if v_rt = 'coach' and v_kind not in ('coach_recognition','coach_of_tournament') then raise exception 'Not a coach certificate'; end if;
  if v_rt = 'referee' and v_kind not in ('official_service','referee_of_tournament') then raise exception 'Not a referee certificate'; end if;
  select * into t from public.tournaments where id = v_t;
  v_tpl := coalesce(v_tpl,
    (select id from public.certificate_templates where tournament_id = v_t and (kinds is null or v_kind = any(kinds)) order by is_default desc, created_at desc limit 1),
    (select id from public.certificate_templates where tournament_id is null and (kinds is null or v_kind = any(kinds)) order by is_default desc limit 1),
    '00000000-0000-4000-8000-00000000c001');
  if jsonb_typeof(p->'profile_ids') = 'array' and jsonb_array_length(p->'profile_ids') > 0 then select array_agg(x) into ids from jsonb_array_elements_text(p->'profile_ids') x;
  elsif v_kind in ('coach_of_tournament','referee_of_tournament') then raise exception 'Choose who gets this award';
  end if;
  for r in
    select c.profile_id, c.person_name, c.team_id, c.team_name,
      jsonb_build_object('played', c.played, 'won', c.won, 'drawn', c.drawn, 'lost', c.lost, 'finish', c.finish, 'role', c.role) stats
    from private.cert_coaches(v_t) c where v_rt = 'coach' and (ids is null or c.profile_id = any(ids))
    union all
    select f.profile_id, f.person_name, null, null, jsonb_build_object('matches', f.matches, 'finals', f.finals, 'biggest', f.biggest)
    from private.cert_referees(v_t) f where v_rt = 'referee' and (ids is null or f.profile_id = any(ids))
  loop
    v_honour := case v_kind when 'coach_of_tournament' then 'Coach of the Tournament' when 'referee_of_tournament' then 'Referee of the Tournament'
      when 'coach_recognition' then coalesce(r.stats->>'role','Head coach') || coalesce(' · ' || nullif(r.stats->>'finish',''), '')
      else 'Match official · ' || (r.stats->>'matches') || ' matches' || coalesce(' · ' || nullif(r.stats->>'biggest',''), '') end;
    rd := private.official_readiness(v_rt, r.profile_id);
    v_status := case when (rd->>'ready')::boolean then 'issued' else 'awaiting_profile' end;
    select id into v_id from public.certificates where tournament_id = v_t and recipient_type = v_rt and profile_id = r.profile_id and kind = v_kind and status in ('issued','awaiting_profile');
    if v_id is not null then
      update public.certificates set template_id = v_tpl, honour = v_honour, player_name = r.person_name, team_id = r.team_id, team_name = r.team_name, stats = r.stats,
        competition_name = t.name, organiser_name = t.organizer_name, missing = array(select jsonb_array_elements_text(to_jsonb(rd->'missing_keys'))), updated_at = now(),
        status = case when status = 'issued' then 'issued' else v_status end, released_at = case when status = 'awaiting_profile' and v_status = 'issued' then now() else released_at end
      where id = v_id;
      n_upd := n_upd + 1;
    else
      insert into public.certificates (code, tournament_id, template_id, recipient_type, profile_id, team_id, kind, honour, player_name, team_name, competition_name, season_label, organiser_name, stats, issued_by, status, missing, released_at)
      values (private.cert_code(), v_t, v_tpl, v_rt, r.profile_id, r.team_id, v_kind, v_honour, r.person_name, r.team_name, t.name,
        coalesce(to_char(t.start_date,'YYYY'), to_char(t.created_at,'YYYY')), t.organizer_name, r.stats, auth.uid(), v_status,
        array(select jsonb_array_elements_text(to_jsonb(rd->'missing_keys'))), case when v_status = 'issued' then now() end) returning id into v_id;
      if v_status = 'issued' then n_new := n_new + 1; else n_held := n_held + 1; end if;
    end if;
    if v_status = 'issued' then
      perform private.cert_notify_any(v_rt, r.profile_id, 'certificate_ready', 'Your certificate has arrived 🎁', 'Your ' || t.name || ' certificate is boxed and waiting for you to open it.', '/certificates/' || v_id, v_id::text);
    else
      perform private.cert_notify_any(v_rt, r.profile_id, 'certificate_needs_profile', 'Complete your profile to get your certificate',
        'Your ' || t.name || ' certificate is waiting. Add: ' || (select string_agg(m->>'label', ', ') from jsonb_array_elements(rd->'missing') m) || '.', '/' || v_rt || '/profile', v_id::text);
    end if;
  end loop;
  return jsonb_build_object('issued', n_new, 'held_for_profile', n_held, 'refreshed', n_upd);
end $$;

-- Release held coach/referee certificates once their profile is complete.
create or replace function private.cert_release_staff() returns trigger language plpgsql security definer set search_path to '' as $$
declare v_rt text := case tg_table_name when 'referee_profiles' then 'referee' else 'coach' end; rd jsonb; c record;
begin
  if not exists (select 1 from public.certificates where recipient_type = v_rt and profile_id = new.id and status = 'awaiting_profile') then return new; end if;
  rd := private.official_readiness(v_rt, new.id);
  if (rd->>'ready')::boolean then
    for c in update public.certificates set status = 'issued', missing = '{}', released_at = now(), updated_at = now()
             where recipient_type = v_rt and profile_id = new.id and status = 'awaiting_profile' returning id, competition_name loop
      perform private.cert_notify_any(v_rt, new.id, 'certificate_ready', 'Your certificate has arrived 🎁', 'Thanks for completing your profile. Your ' || c.competition_name || ' certificate is ready.', '/certificates/' || c.id, c.id::text);
    end loop;
  end if;
  return new;
end $$;
drop trigger if exists trg_cert_release_referee on public.referee_profiles;
create trigger trg_cert_release_referee after update of photo_url, full_name, phone, whatsapp, user_id on public.referee_profiles for each row execute function private.cert_release_staff();
drop trigger if exists trg_cert_release_coach on public.coach_profiles;
create trigger trg_cert_release_coach after update of photo_url, display_name, user_id on public.coach_profiles for each row execute function private.cert_release_staff();

-- Payload: person block works for all recipient types.
create or replace function private.cert_payload(r public.certificates) returns jsonb language sql stable security definer set search_path to '' as $$
  select jsonb_build_object(
    'id', r.id, 'code', r.code, 'status', r.status, 'revoked_reason', r.revoked_reason, 'kind', r.kind, 'honour', r.honour, 'recipient_type', r.recipient_type,
    'player_name', r.player_name, 'team_name', r.team_name, 'competition', r.competition_name, 'season', r.season_label, 'organiser', r.organiser_name,
    'stats', r.stats, 'issued_at', coalesce(r.released_at, r.issued_at), 'note', r.note, 'verify_url', 'https://skor.africa/certificate/' || r.code,
    'skor_branding', coalesce((select ct.show_skor_branding from public.certificate_templates ct where ct.id = r.template_id), true) or not private.cert_white_label_allowed(r.tournament_id),
    'skor_logo', 'https://skor.africa/icon-512.png',
    'player', case r.recipient_type
      when 'referee' then (select jsonb_build_object('slug', p.id, 'photo', p.photo_url, 'verified', coalesce(p.is_verified,false), 'url', '/referee/' || p.id) from public.referee_profiles p where p.id = r.profile_id)
      when 'coach' then (select jsonb_build_object('slug', coalesce(p.slug, p.id), 'photo', p.photo_url, 'verified', coalesce(p.verified,false), 'url', '/coach/' || coalesce(p.slug, p.id)) from public.coach_profiles p where p.id = r.profile_id)
      else (select jsonb_build_object('slug', p.public_slug, 'photo', p.photo_url, 'verified', p.verification_status = 'verified', 'institution', p.institution, 'department', p.department, 'url', '/player/cv/' || p.public_slug) from public.player_profiles p where p.id = r.profile_id) end,
    'competition_info', (select jsonb_build_object('slug', t.slug, 'logo_url', t.logo_url, 'accent', t.accent_color, 'end_date', t.end_date, 'city', t.location_city, 'state', t.location_state) from public.tournaments t where t.id = r.tournament_id),
    'template', coalesce((select to_jsonb(ct) - 'created_by' from public.certificate_templates ct where ct.id = r.template_id),
                         (select to_jsonb(ct) - 'created_by' from public.certificate_templates ct where ct.id = '00000000-0000-4000-8000-00000000c001'))
  );
$$;

-- Organiser overview of coaches and referees.
create or replace function public.skor_cert_staff_overview(p_tournament text)
returns jsonb language plpgsql stable security definer set search_path to '' as $$
begin
  if not private.cert_can_manage(p_tournament) then raise exception 'Only the organiser can manage certificates'; end if;
  return jsonb_build_object(
    'referees', coalesce((select jsonb_agg(jsonb_build_object('profile_id', f.profile_id, 'name', f.person_name, 'photo', f.photo_url, 'claimed', f.claimed, 'matches', f.matches, 'finals', f.finals, 'biggest', f.biggest,
       'readiness', private.official_readiness('referee', f.profile_id),
       'certificates', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'kind', c.kind, 'status', c.status, 'code', case when c.status = 'issued' then c.code end)) from public.certificates c where c.tournament_id = p_tournament and c.recipient_type = 'referee' and c.profile_id = f.profile_id and c.status <> 'revoked'), '[]'))
       order by f.matches desc) from private.cert_referees(p_tournament) f), '[]'),
    'coaches', coalesce((select jsonb_agg(jsonb_build_object('profile_id', c.profile_id, 'name', c.person_name, 'photo', c.photo_url, 'claimed', c.claimed, 'team', c.team_name, 'role', c.role,
       'record', c.won || '-' || c.drawn || '-' || c.lost, 'finish', c.finish, 'readiness', private.official_readiness('coach', c.profile_id),
       'certificates', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'kind', x.kind, 'status', x.status, 'code', case when x.status = 'issued' then x.code end)) from public.certificates x where x.tournament_id = p_tournament and x.recipient_type = 'coach' and x.profile_id = c.profile_id and x.status <> 'revoked'), '[]'))
       order by c.team_name) from private.cert_coaches(p_tournament) c), '[]'));
end $$;

-- Coaches and referees see their own certificates.
create or replace function public.skor_my_staff_certificates()
returns jsonb language sql stable security definer set search_path to '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'recipient', c.recipient_type, 'kind', c.kind, 'honour', c.honour, 'competition', c.competition_name, 'season', c.season_label,
     'status', c.status, 'code', case when c.status = 'issued' then c.code end, 'missing', c.missing, 'opened', c.opened_at is not null) order by c.issued_at desc), '[]')
  from public.certificates c
  where (c.recipient_type = 'referee' and c.profile_id in (select id from public.referee_profiles where user_id = auth.uid()::text))
     or (c.recipient_type = 'coach' and c.profile_id in (select id from public.coach_profiles where user_id = auth.uid()));
$$;

-- Opening the gift box works for coaches and referees too.
create or replace function public.skor_cert_open(p_id uuid)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare r public.certificates%rowtype; first boolean;
begin
  select * into r from public.certificates where id = p_id;
  if not found or private.cert_recipient_user(r.recipient_type, r.profile_id) is distinct from auth.uid() then raise exception 'Certificate not found'; end if;
  if r.status = 'awaiting_profile' then
    return jsonb_build_object('status', 'awaiting_profile', 'readiness', case when r.recipient_type = 'player' then private.player_readiness(r.profile_id, r.tournament_id) else private.official_readiness(r.recipient_type, r.profile_id) end);
  end if;
  first := r.opened_at is null;
  update public.certificates set opened_at = coalesce(opened_at, now()), open_count = open_count + 1 where id = p_id;
  return private.cert_payload(r) || jsonb_build_object('first_open', first);
end $$;

revoke all on function private.cert_referees(text), private.cert_coaches(text), private.official_readiness(text,text), private.cert_note_staff(public.certificates),
  private.cert_recipient_user(text,text), private.cert_notify_any(text,text,text,text,text,text,text), private.cert_release_staff() from public, anon, authenticated;
revoke all on function public.skor_cert_issue_staff(jsonb), public.skor_cert_staff_overview(text), public.skor_my_staff_certificates() from public, anon;
grant execute on function public.skor_cert_issue_staff(jsonb), public.skor_cert_staff_overview(text), public.skor_my_staff_certificates() to authenticated;;
