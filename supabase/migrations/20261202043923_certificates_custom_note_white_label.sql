-- certificates_custom_note_white_label (already applied to the live database)
-- Organiser's own note (free) + removing SKOR branding (premium: Competition Pro).

insert into public.commercial_features (feature_key, name, description, value_type, status)
select 'competition.certificate_white_label', 'Certificates without SKOR branding',
  'Remove the SKOR Africa logo and sign-off from certificates, the gift box and the note. Verification by QR code stays.', 'boolean', 'active'
where not exists (select 1 from public.commercial_features where feature_key = 'competition.certificate_white_label');

insert into public.commercial_plan_features (plan_id, feature_id, entitlement_value)
select p.id, f.id, 'true'::jsonb from public.commercial_plans p, public.commercial_features f
where p.plan_key in ('competition.pro','institution.pro','sports_office.pro') and f.feature_key = 'competition.certificate_white_label'
  and not exists (select 1 from public.commercial_plan_features x where x.plan_id = p.id and x.feature_id = f.id);

alter table public.certificate_templates add column if not exists show_skor_branding boolean not null default true;
alter table public.certificate_templates add column if not exists sign_off text; -- e.g. "With love, the IHFL Organising Committee"

-- Premium check: the competition (or its organiser) has the feature, or SKOR granted it.
create or replace function private.cert_white_label_allowed(p_tournament text)
returns boolean language sql stable security definer set search_path to '' as $$
  select coalesce(public.has_commercial_entitlement('competition', p_tournament, 'competition.certificate_white_label'), false)
      or coalesce(public.has_commercial_entitlement('organizer', (select created_by::text from public.tournaments where id = p_tournament), 'competition.certificate_white_label'), false);
$$;

-- Note: organiser's own words if written; SKOR's sign-off only when SKOR branding shows.
create or replace function private.cert_fill_note() returns trigger language plpgsql security definer set search_path to '' as $$
declare tpl public.certificate_templates%rowtype; branded boolean;
begin
  select * into tpl from public.certificate_templates where id = new.template_id;
  branded := coalesce(tpl.show_skor_branding, true) or not private.cert_white_label_allowed(new.tournament_id);
  new.note := private.cert_note(new, tpl.message);
  if coalesce(trim(tpl.message),'') <> '' then
    new.note := 'Dear ' || initcap(split_part(trim(new.player_name), ' ', 1)) || E',\n\n' || new.note || E'\n\n'
      || coalesce(nullif(trim(tpl.sign_off),''), 'With pride,' || E'\n' || coalesce(nullif(trim(new.organiser_name),''), 'The ' || new.competition_name || ' family'))
      || case when branded then E'\n& SKOR Africa' else '' end;
  else
    if nullif(trim(tpl.sign_off),'') is not null then
      new.note := regexp_replace(new.note, E'\\n\\nWith pride,\\n.*?(\\n\\nP\\.S\\.)', E'\n\n' || replace(trim(tpl.sign_off), '\', '\\') || case when branded then E'\n& SKOR Africa' else '' end || E'\\1');
    elsif not branded then
      new.note := replace(new.note, ' & SKOR Africa', '');
    end if;
  end if;
  return new;
end $$;

-- Organisers save templates: enforce the premium rule here.
do $$ declare src text;
begin
  src := pg_get_functiondef('public.skor_cert_template_save(jsonb)'::regprocedure);
  src := replace(src, 'if coalesce(trim(p->>''name''),'''') = '''' then raise exception ''Give the template a name''; end if;',
    'if coalesce(trim(p->>''name''),'''') = '''' then raise exception ''Give the template a name''; end if;
  if coalesce((p->>''show_skor_branding'')::boolean, true) = false and not private.cert_white_label_allowed(v_t) and not private.current_user_is_admin() then
    raise exception ''Removing SKOR branding is a Competition Pro feature. Upgrade to remove it.'';
  end if;
  if length(coalesce(p->>''message'','''')) > 1500 then raise exception ''Keep the note under 1,500 characters''; end if;');
  src := replace(src, 'returning * into r;
  else', 'returning * into r;
    update public.certificate_templates set show_skor_branding = coalesce((p->>''show_skor_branding'')::boolean, true), message = nullif(trim(p->>''message''),''''), sign_off = nullif(trim(p->>''sign_off''),''''), kinds = coalesce(array(select jsonb_array_elements_text(p->''kinds'')), kinds) where id = r.id returning * into r;
  else');
  src := replace(src, 'where id = v_id returning * into r;', 'where id = v_id returning * into r;
    update public.certificate_templates set show_skor_branding = coalesce((p->>''show_skor_branding'')::boolean, true), message = nullif(trim(p->>''message''),''''), sign_off = nullif(trim(p->>''sign_off''),''''),
      kinds = case when jsonb_typeof(p->''kinds'') = ''array'' then array(select jsonb_array_elements_text(p->''kinds'')) else kinds end where id = v_id returning * into r;
    update public.certificates set updated_at = now(), template_id = template_id where template_id = v_id and status in (''issued'',''awaiting_profile'');');
  execute src;
end $$;

-- The note must be recalculated when the template note changes (trigger watches template_id; force it).
drop trigger if exists trg_cert_note on public.certificates;
create trigger trg_cert_note before insert or update of stats, honour, template_id, player_name, team_name, kind, updated_at on public.certificates
  for each row execute function private.cert_fill_note();

-- Live preview while the organiser types: uses a real player from their competition.
create or replace function public.skor_cert_note_preview(p_tournament text, p_message text, p_sign_off text default null, p_kind text default 'participation', p_show_skor boolean default true)
returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare c public.certificates; pl record; t public.tournaments%rowtype; branded boolean; note text;
begin
  if not private.cert_can_manage(p_tournament) then raise exception 'Only the organiser can manage certificates'; end if;
  select * into t from public.tournaments where id = p_tournament;
  select * into pl from private.cert_players(p_tournament) order by goals desc, apps desc limit 1;
  c.player_name := coalesce(pl.player_name, 'Ade Player'); c.team_name := coalesce(pl.team_name, 'Your Team'); c.profile_id := coalesce(pl.profile_id, 'x');
  c.competition_name := t.name; c.organiser_name := t.organizer_name; c.kind := coalesce(p_kind,'participation');
  c.honour := case p_kind when 'top_scorer' then 'Top Scorer' when 'best_player' then 'Player of the Tournament' else null end;
  c.stats := jsonb_build_object('apps', coalesce(pl.apps,0), 'goals', coalesce(pl.goals,0));
  branded := coalesce(p_show_skor, true) or not private.cert_white_label_allowed(p_tournament);
  note := private.cert_note(c, p_message);
  if coalesce(trim(p_message),'') <> '' then
    note := 'Dear ' || initcap(split_part(trim(c.player_name), ' ', 1)) || E',\n\n' || note || E'\n\n'
      || coalesce(nullif(trim(p_sign_off),''), 'With pride,' || E'\n' || coalesce(nullif(trim(t.organizer_name),''), 'The ' || t.name || ' family'))
      || case when branded then E'\n& SKOR Africa' else '' end;
  elsif not branded then note := replace(note, ' & SKOR Africa', '');
  end if;
  return jsonb_build_object('note', note, 'sample_player', c.player_name, 'skor_branding', branded,
    'white_label_allowed', private.cert_white_label_allowed(p_tournament),
    'placeholders', jsonb_build_array('{first_name}','{name}','{team}','{competition}','{honour}'));
end $$;

-- Pages learn whether to show SKOR branding.
create or replace function private.cert_payload(r public.certificates) returns jsonb language sql stable security definer set search_path to '' as $$
  select jsonb_build_object(
    'id', r.id, 'code', r.code, 'status', r.status, 'revoked_reason', r.revoked_reason, 'kind', r.kind, 'honour', r.honour,
    'player_name', r.player_name, 'team_name', r.team_name, 'competition', r.competition_name, 'season', r.season_label, 'organiser', r.organiser_name,
    'stats', r.stats, 'issued_at', coalesce(r.released_at, r.issued_at), 'note', r.note, 'verify_url', 'https://skor.africa/certificate/' || r.code,
    'skor_branding', coalesce((select ct.show_skor_branding from public.certificate_templates ct where ct.id = r.template_id), true) or not private.cert_white_label_allowed(r.tournament_id),
    'skor_logo', 'https://skor.africa/icon-512.png',
    'player', (select jsonb_build_object('slug', p.public_slug, 'photo', p.photo_url, 'verified', p.verification_status = 'verified', 'institution', p.institution, 'department', p.department) from public.player_profiles p where p.id = r.profile_id),
    'competition_info', (select jsonb_build_object('slug', t.slug, 'logo_url', t.logo_url, 'accent', t.accent_color, 'end_date', t.end_date, 'city', t.location_city, 'state', t.location_state) from public.tournaments t where t.id = r.tournament_id),
    'template', coalesce((select to_jsonb(ct) - 'created_by' from public.certificate_templates ct where ct.id = r.template_id),
                         (select to_jsonb(ct) - 'created_by' from public.certificate_templates ct where ct.id = '00000000-0000-4000-8000-00000000c001'))
  );
$$;

revoke all on function private.cert_white_label_allowed(text) from public, anon, authenticated;
revoke all on function public.skor_cert_note_preview(text, text, text, text, boolean) from public, anon;
grant execute on function public.skor_cert_note_preview(text, text, text, text, boolean) to authenticated;;
