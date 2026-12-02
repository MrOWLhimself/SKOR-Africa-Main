-- competition_certificates (already applied to the live database)
-- v338: digital certificates for players who played in a competition. Organisers can upload their own template.

create table if not exists public.certificate_templates (
  id uuid primary key default gen_random_uuid(),
  tournament_id text references public.tournaments(id) on delete cascade, -- null = SKOR built-in template
  name text not null,
  style text not null default 'custom' check (style in ('classic','modern','custom')),
  orientation text not null default 'landscape' check (orientation in ('landscape','portrait')),
  background_url text,          -- organiser's uploaded design (PNG/JPG). Null = SKOR draws the design.
  layout jsonb not null default '{}', -- where each field goes on the background, in % of width/height
  accent_color text,
  logo_url text,
  signatory_name text,
  signatory_title text,
  signature_url text,
  second_signatory_name text,
  second_signatory_title text,
  second_signature_url text,
  is_default boolean not null default false,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists certificate_templates_tournament_idx on public.certificate_templates(tournament_id);
alter table public.certificate_templates enable row level security;
revoke all on public.certificate_templates from anon, authenticated;

create table if not exists public.certificates (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  tournament_id text not null references public.tournaments(id) on delete cascade,
  template_id uuid references public.certificate_templates(id) on delete set null,
  profile_id text not null,
  team_id text,
  kind text not null default 'participation' check (kind in ('participation','champion','runner_up','third_place','top_scorer','best_player','best_goalkeeper','best_young_player','fair_play','custom')),
  honour text,                 -- the line printed for awards, e.g. "Top Scorer — 9 goals"
  player_name text not null,
  team_name text,
  competition_name text not null,
  season_label text,
  organiser_name text,
  stats jsonb not null default '{}',
  status text not null default 'issued' check (status in ('issued','revoked')),
  revoked_reason text,
  issued_by uuid,
  issued_at timestamptz not null default now(),
  views int not null default 0,
  downloads int not null default 0,
  updated_at timestamptz not null default now()
);
create unique index if not exists certificates_one_per_kind on public.certificates(tournament_id, profile_id, kind) where status='issued';
create index if not exists certificates_profile_idx on public.certificates(profile_id);
alter table public.certificates enable row level security;
revoke all on public.certificates from anon, authenticated;

-- Uploads: certificate-templates/<tournament_id>/<file>. Public read so the certificate can be drawn anywhere.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('certificate-templates','certificate-templates', true, 5242880, array['image/png','image/jpeg','image/webp'])
on conflict (id) do update set public = true, file_size_limit = 5242880, allowed_mime_types = array['image/png','image/jpeg','image/webp'];

drop policy if exists "certificate templates read" on storage.objects;
create policy "certificate templates read" on storage.objects for select using (bucket_id = 'certificate-templates');
drop policy if exists "certificate templates organiser write" on storage.objects;
create policy "certificate templates organiser write" on storage.objects for insert to authenticated
  with check (bucket_id = 'certificate-templates' and private.can_manage_tournament((storage.foldername(name))[1]));
drop policy if exists "certificate templates organiser update" on storage.objects;
create policy "certificate templates organiser update" on storage.objects for update to authenticated
  using (bucket_id = 'certificate-templates' and private.can_manage_tournament((storage.foldername(name))[1]));
drop policy if exists "certificate templates organiser delete" on storage.objects;
create policy "certificate templates organiser delete" on storage.objects for delete to authenticated
  using (bucket_id = 'certificate-templates' and private.can_manage_tournament((storage.foldername(name))[1]));

-- Built-in SKOR designs every organiser can use.
insert into public.certificate_templates (id, tournament_id, name, style, orientation, is_default, layout)
values
 ('00000000-0000-4000-8000-00000000c001', null, 'SKOR Classic', 'classic', 'landscape', true, '{}'),
 ('00000000-0000-4000-8000-00000000c002', null, 'SKOR Modern', 'modern', 'landscape', false, '{}')
on conflict (id) do nothing;

create or replace function private.cert_code() returns text language plpgsql as $$
declare a text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; s text; i int;
begin
  loop
    s := 'SKC-';
    for i in 1..8 loop s := s || substr(a, 1 + floor(random()*length(a))::int, 1); if i = 4 then s := s || '-'; end if; end loop;
    exit when not exists (select 1 from public.certificates where code = s);
  end loop;
  return s;
end $$;

create or replace function private.cert_can_manage(p_tournament text) returns boolean language sql stable security definer set search_path to '' as $$
  select auth.uid() is not null and (private.current_user_is_admin() or private.can_manage_tournament(p_tournament));
$$;

-- Players who appeared in at least one completed match of the competition, with their numbers.
create or replace function private.cert_players(p_tournament text)
returns table(profile_id text, player_name text, photo_url text, claimed boolean, team_id text, team_name text, apps int, starts int, goals int, assists int, minutes int, motm int, clean_sheets int, yellow int, red int)
language sql stable security definer set search_path to '' as $$
  with r as (
    select pmr.* from public.player_match_records pmr join public.matches m on m.id = pmr.match_id
    where pmr.tournament_id = p_tournament and pmr.profile_id is not null and pmr.appearance
      and lower(coalesce(m.status,'')) in ('completed','ft','full_time','finished','final')
      and coalesce(m.publication_status,'') <> 'CORRECTION_REQUIRED'
  ), t as (
    select r.profile_id, (array_agg(r.team_id order by r.created_at desc))[1] team_id,
      count(distinct r.match_id)::int apps, coalesce(sum(r.starts),0)::int starts, coalesce(sum(r.goals),0)::int goals, coalesce(sum(r.assists),0)::int assists,
      coalesce(sum(r.minutes_played),0)::int minutes, count(*) filter (where r.player_of_match)::int motm, count(*) filter (where r.clean_sheet)::int clean_sheets,
      coalesce(sum(r.yellow_cards),0)::int yellow, coalesce(sum(r.red_cards),0)::int red
    from r group by r.profile_id
  )
  select t.profile_id, p.full_name, p.photo_url, p.user_id is not null, t.team_id, tm.name, t.apps, t.starts, t.goals, t.assists, t.minutes, t.motm, t.clean_sheets, t.yellow, t.red
  from t join public.player_profiles p on p.id = t.profile_id left join public.teams tm on tm.id::text = t.team_id;
$$;

-- Organiser: who can get a certificate, what is already issued, and suggested award winners.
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
        'top_scorer', top > 0 and c.goals = top,
        'issued', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'kind', x.kind, 'code', x.code, 'honour', x.honour)) from public.certificates x where x.tournament_id = p_tournament and x.profile_id = c.profile_id and x.status = 'issued'), '[]'))
        order by c.team_name, c.player_name) from private.cert_players(p_tournament) c), '[]'),
    'templates', coalesce((select jsonb_agg(to_jsonb(ct) order by ct.tournament_id nulls first, ct.created_at) from public.certificate_templates ct where ct.tournament_id is null or ct.tournament_id = p_tournament), '[]'),
    'issued_count', (select count(*) from public.certificates where tournament_id = p_tournament and status = 'issued')
  );
end $$;

-- Organiser: add or edit a template (their uploaded design + where the text goes + signatures).
create or replace function public.skor_cert_template_save(p jsonb)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare v_id uuid := nullif(p->>'id','')::uuid; v_t text := p->>'tournament_id'; r public.certificate_templates%rowtype;
begin
  if v_id is not null then
    select * into r from public.certificate_templates where id = v_id;
    if not found or r.tournament_id is null then raise exception 'Template not found'; end if;
    v_t := r.tournament_id;
  end if;
  if v_t is null or not private.cert_can_manage(v_t) then raise exception 'Only the organiser can manage certificates'; end if;
  if coalesce(trim(p->>'name'),'') = '' then raise exception 'Give the template a name'; end if;
  if coalesce(p->>'background_url','') <> '' and p->>'background_url' !~ '^https://' then raise exception 'Upload the design image first'; end if;
  if v_id is null then
    insert into public.certificate_templates (tournament_id, name, style, orientation, background_url, layout, accent_color, logo_url, signatory_name, signatory_title, signature_url,
      second_signatory_name, second_signatory_title, second_signature_url, created_by)
    values (v_t, trim(p->>'name'), case when coalesce(p->>'background_url','') = '' then coalesce(nullif(p->>'style',''),'classic') else 'custom' end,
      coalesce(nullif(p->>'orientation',''),'landscape'), nullif(p->>'background_url',''), coalesce(p->'layout','{}'), nullif(p->>'accent_color',''), nullif(p->>'logo_url',''),
      nullif(p->>'signatory_name',''), nullif(p->>'signatory_title',''), nullif(p->>'signature_url',''),
      nullif(p->>'second_signatory_name',''), nullif(p->>'second_signatory_title',''), nullif(p->>'second_signature_url',''), auth.uid())
    returning * into r;
  else
    update public.certificate_templates set name = trim(p->>'name'),
      style = case when coalesce(p->>'background_url','') = '' then coalesce(nullif(p->>'style',''),'classic') else 'custom' end,
      orientation = coalesce(nullif(p->>'orientation',''),'landscape'), background_url = nullif(p->>'background_url',''), layout = coalesce(p->'layout','{}'),
      accent_color = nullif(p->>'accent_color',''), logo_url = nullif(p->>'logo_url',''), signatory_name = nullif(p->>'signatory_name',''), signatory_title = nullif(p->>'signatory_title',''),
      signature_url = nullif(p->>'signature_url',''), second_signatory_name = nullif(p->>'second_signatory_name',''), second_signatory_title = nullif(p->>'second_signatory_title',''),
      second_signature_url = nullif(p->>'second_signature_url',''), updated_at = now()
    where id = v_id returning * into r;
  end if;
  return to_jsonb(r);
end $$;

create or replace function public.skor_cert_template_delete(p_id uuid)
returns void language plpgsql security definer set search_path to '' as $$
declare r public.certificate_templates%rowtype;
begin
  select * into r from public.certificate_templates where id = p_id;
  if not found or r.tournament_id is null or not private.cert_can_manage(r.tournament_id) then raise exception 'Template not found'; end if;
  delete from public.certificate_templates where id = p_id; -- issued certificates fall back to SKOR Classic
end $$;

-- Organiser: issue certificates. p = {tournament_id, template_id, kind, honour, profile_ids:[...]}.
-- Participation with no profile_ids = everyone who played. Issuing again refreshes the numbers and keeps the same code.
create or replace function public.skor_cert_issue(p jsonb)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare v_t text := p->>'tournament_id'; v_kind text := coalesce(nullif(p->>'kind',''),'participation'); v_tpl uuid := nullif(p->>'template_id','')::uuid;
  t public.tournaments%rowtype; ids text[]; c record; n_new int := 0; n_upd int := 0; v_honour text;
begin
  if not private.cert_can_manage(v_t) then raise exception 'Only the organiser can manage certificates'; end if;
  select * into t from public.tournaments where id = v_t;
  if v_tpl is not null and not exists (select 1 from public.certificate_templates where id = v_tpl and (tournament_id is null or tournament_id = v_t)) then raise exception 'Template not found'; end if;
  v_tpl := coalesce(v_tpl, (select id from public.certificate_templates where tournament_id = v_t order by is_default desc, created_at desc limit 1), '00000000-0000-4000-8000-00000000c001');
  if jsonb_typeof(p->'profile_ids') = 'array' and jsonb_array_length(p->'profile_ids') > 0 then
    select array_agg(x) into ids from jsonb_array_elements_text(p->'profile_ids') x;
  elsif v_kind = 'participation' then
    select array_agg(profile_id) into ids from private.cert_players(v_t);
  else raise exception 'Choose the player(s) for this award';
  end if;
  if v_kind <> 'participation' and coalesce(trim(p->>'honour'),'') = '' and v_kind = 'custom' then raise exception 'Write the award name'; end if;
  for c in select * from private.cert_players(v_t) where profile_id = any(ids) loop
    v_honour := coalesce(nullif(trim(p->>'honour'),''), case v_kind
      when 'champion' then 'Champions' when 'runner_up' then 'Runners-up' when 'third_place' then 'Third place'
      when 'top_scorer' then 'Top Scorer — ' || c.goals || ' goal' || case when c.goals = 1 then '' else 's' end
      when 'best_player' then 'Player of the Tournament' when 'best_goalkeeper' then 'Best Goalkeeper' when 'best_young_player' then 'Best Young Player'
      when 'fair_play' then 'Fair Play Award' else null end);
    update public.certificates set template_id = v_tpl, honour = v_honour, player_name = c.player_name, team_id = c.team_id, team_name = c.team_name,
      competition_name = t.name, organiser_name = t.organizer_name,
      stats = jsonb_build_object('apps', c.apps, 'starts', c.starts, 'goals', c.goals, 'assists', c.assists, 'minutes', c.minutes, 'motm', c.motm, 'clean_sheets', c.clean_sheets),
      updated_at = now()
    where tournament_id = v_t and profile_id = c.profile_id and kind = v_kind and status = 'issued';
    if found then n_upd := n_upd + 1; continue; end if;
    insert into public.certificates (code, tournament_id, template_id, profile_id, team_id, kind, honour, player_name, team_name, competition_name, season_label, organiser_name, stats, issued_by)
    values (private.cert_code(), v_t, v_tpl, c.profile_id, c.team_id, v_kind, v_honour, c.player_name, c.team_name, t.name,
      coalesce(to_char(t.start_date,'YYYY'), to_char(t.created_at,'YYYY')), t.organizer_name,
      jsonb_build_object('apps', c.apps, 'starts', c.starts, 'goals', c.goals, 'assists', c.assists, 'minutes', c.minutes, 'motm', c.motm, 'clean_sheets', c.clean_sheets), auth.uid());
    n_new := n_new + 1;
  end loop;
  return jsonb_build_object('issued', n_new, 'refreshed', n_upd, 'skipped', coalesce(array_length(ids,1),0) - n_new - n_upd);
end $$;

create or replace function public.skor_cert_revoke(p_id uuid, p_reason text)
returns void language plpgsql security definer set search_path to '' as $$
declare r public.certificates%rowtype;
begin
  select * into r from public.certificates where id = p_id;
  if not found or not private.cert_can_manage(r.tournament_id) then raise exception 'Certificate not found'; end if;
  if coalesce(trim(p_reason),'') = '' then raise exception 'Give a reason'; end if;
  update public.certificates set status = 'revoked', revoked_reason = trim(p_reason), updated_at = now() where id = p_id;
end $$;

-- Everything needed to draw one certificate.
create or replace function private.cert_payload(r public.certificates) returns jsonb language sql stable security definer set search_path to '' as $$
  select jsonb_build_object(
    'id', r.id, 'code', r.code, 'status', r.status, 'revoked_reason', r.revoked_reason, 'kind', r.kind, 'honour', r.honour,
    'player_name', r.player_name, 'team_name', r.team_name, 'competition', r.competition_name, 'season', r.season_label, 'organiser', r.organiser_name,
    'stats', r.stats, 'issued_at', r.issued_at, 'verify_url', 'https://skor.africa/certificate/' || r.code,
    'player', (select jsonb_build_object('slug', p.public_slug, 'photo', p.photo_url, 'verified', p.verification_status = 'verified') from public.player_profiles p where p.id = r.profile_id),
    'competition_info', (select jsonb_build_object('slug', t.slug, 'logo_url', t.logo_url, 'accent', t.accent_color, 'end_date', t.end_date) from public.tournaments t where t.id = r.tournament_id),
    'template', coalesce((select to_jsonb(ct) - 'created_by' from public.certificate_templates ct where ct.id = r.template_id),
                         (select to_jsonb(ct) - 'created_by' from public.certificate_templates ct where ct.id = '00000000-0000-4000-8000-00000000c001'))
  );
$$;

-- Public: check a certificate by its code (QR code on the certificate opens this).
create or replace function public.skor_cert_verify(p_code text)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare r public.certificates%rowtype;
begin
  select * into r from public.certificates where code = upper(trim(p_code));
  if not found then return jsonb_build_object('found', false); end if;
  update public.certificates set views = views + 1 where id = r.id;
  return jsonb_build_object('found', true) || private.cert_payload(r);
end $$;

create or replace function public.skor_cert_downloaded(p_code text) returns void language sql security definer set search_path to '' as $$
  update public.certificates set downloads = downloads + 1 where code = upper(trim(p_code)) and status = 'issued';
$$;

-- Public: a player's certificates (for the player page and CV).
create or replace function public.skor_player_certificates(p_ref text)
returns jsonb language sql stable security definer set search_path to '' as $$
  with p as (select id from public.player_profiles where id = p_ref or public_slug = p_ref or p_ref = any(coalesce(previous_slugs,'{}')) limit 1)
  select coalesce(jsonb_agg(jsonb_build_object('code', c.code, 'kind', c.kind, 'honour', c.honour, 'competition', c.competition_name, 'season', c.season_label,
     'team', c.team_name, 'issued_at', c.issued_at, 'stats', c.stats) order by c.issued_at desc), '[]')
  from public.certificates c join p on p.id = c.profile_id where c.status = 'issued';
$$;

-- Organiser: every certificate in the competition, ready to draw (for "download all").
create or replace function public.skor_cert_list(p_tournament text)
returns jsonb language plpgsql stable security definer set search_path to '' as $$
begin
  if not private.cert_can_manage(p_tournament) then raise exception 'Only the organiser can manage certificates'; end if;
  return coalesce((select jsonb_agg(private.cert_payload(c) order by c.team_name, c.player_name, c.kind) from public.certificates c where c.tournament_id = p_tournament and c.status = 'issued'), '[]');
end $$;

revoke all on function private.cert_code(), private.cert_can_manage(text), private.cert_players(text), private.cert_payload(public.certificates) from public, anon, authenticated;
revoke all on function public.skor_cert_overview(text), public.skor_cert_template_save(jsonb), public.skor_cert_template_delete(uuid), public.skor_cert_issue(jsonb),
  public.skor_cert_revoke(uuid, text), public.skor_cert_list(text) from public, anon;
grant execute on function public.skor_cert_overview(text), public.skor_cert_template_save(jsonb), public.skor_cert_template_delete(uuid), public.skor_cert_issue(jsonb),
  public.skor_cert_revoke(uuid, text), public.skor_cert_list(text) to authenticated;
revoke all on function public.skor_cert_verify(text), public.skor_cert_downloaded(text), public.skor_player_certificates(text) from public;
grant execute on function public.skor_cert_verify(text), public.skor_cert_downloaded(text), public.skor_player_certificates(text) to anon, authenticated;;
