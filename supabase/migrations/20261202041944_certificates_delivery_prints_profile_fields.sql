-- certificates_delivery_prints_profile_fields (already applied to the live database)
-- v338c: student/identity profile fields, private contact details, emotional certificate note + unboxing tracking, framed print orders.

-- 1. Profile fields. Public: institution, department, level, state of origin. Private: phone, matric number, emergency contact.
alter table public.player_profiles add column if not exists institution text;
alter table public.player_profiles add column if not exists department text;
alter table public.player_profiles add column if not exists study_level text;
alter table public.player_profiles add column if not exists state_of_origin text;

create table if not exists public.player_private_details (
  profile_id text primary key,
  phone_e164 text,
  matric_number text,
  emergency_contact_name text,
  emergency_contact_phone text,
  emergency_contact_relation text,
  updated_at timestamptz not null default now()
);
alter table public.player_private_details enable row level security;
revoke all on public.player_private_details from anon, authenticated;

-- Extra details a competition requires before certificates (e.g. university leagues need student details).
alter table public.tournaments add column if not exists certificate_requirements text[] not null default '{}';
update public.tournaments set certificate_requirements = array['institution','department','study_level','matric_number']
 where id = 'f83b5470-8da8-4192-a4e1-da641a5fcd87';

create or replace function private.player_readiness(p_profile text, p_tournament text default null)
returns jsonb language sql stable security definer set search_path to '' as $$
  with p as (select pp.*, sp.date_of_birth dob, sp.gender, d.phone_e164 phone, d.matric_number, d.emergency_contact_name ec_name, d.emergency_contact_phone ec_phone
             from public.player_profiles pp left join public.sport_people sp on sp.id = pp.sport_person_id left join public.player_private_details d on d.profile_id = pp.id
             where pp.id = p_profile),
  extra_req as (select coalesce((select certificate_requirements from public.tournaments where id = p_tournament), '{}') r),
  req as (
    select k, label, ok from p, lateral (values
      ('account', 'Claim your player profile (sign in and claim it)', p.user_id is not null),
      ('photo', 'Upload a clear passport photograph', coalesce(p.photo_url,'') <> ''),
      ('full_name', 'Your full name (first name and surname)', array_length(regexp_split_to_array(trim(coalesce(p.full_name,'')), '\s+'), 1) >= 2),
      ('date_of_birth', 'Date of birth', p.dob is not null),
      ('gender', 'Gender', coalesce(p.gender,'') <> ''),
      ('position', 'Playing position', coalesce(p.primary_position,'') <> ''),
      ('nationality', 'Nationality', coalesce(p.nationality, p.nationality_country_code, '') <> ''),
      ('phone', 'Phone number (kept private)', coalesce(p.phone,'') <> '')
    ) v(k, label, ok)
    union all
    select k, label, ok from p, extra_req, lateral (values
      ('institution', 'School / institution', coalesce(p.institution,'') <> ''),
      ('department', 'Department', coalesce(p.department,'') <> ''),
      ('study_level', 'Level (e.g. 200L)', coalesce(p.study_level,'') <> ''),
      ('matric_number', 'Matric number (kept private)', coalesce(p.matric_number,'') <> ''),
      ('state_of_origin', 'State of origin', coalesce(p.state_of_origin,'') <> ''),
      ('emergency_contact', 'Emergency contact (kept private)', coalesce(p.ec_name,'') <> '' and coalesce(p.ec_phone,'') <> '')
    ) v(k, label, ok) where k = any(extra_req.r)
  ),
  extra as (
    select k, label, ok from p, extra_req, lateral (values
      ('state_of_origin', 'State of origin', coalesce(p.state_of_origin,'') <> ''),
      ('emergency_contact', 'Emergency contact', coalesce(p.ec_name,'') <> '' and coalesce(p.ec_phone,'') <> ''),
      ('institution', 'School / institution', coalesce(p.institution,'') <> ''),
      ('preferred_foot', 'Preferred foot', coalesce(p.preferred_foot,'') <> ''),
      ('height', 'Height', p.height is not null),
      ('weight', 'Weight', p.weight is not null),
      ('jersey_number', 'Usual shirt number', p.jersey_number is not null),
      ('bio', 'Short bio', coalesce(p.bio,'') <> ''),
      ('video', 'Highlight video link', coalesce(p.youtube_url,'') <> ''),
      ('verified', 'Verified badge (ID check)', p.verification_status = 'verified')
    ) v(k, label, ok) where not (k = any(extra_req.r))
  )
  select jsonb_build_object(
    'found', exists(select 1 from p),
    'ready', coalesce((select bool_and(ok) from req), false),
    'missing', coalesce((select jsonb_agg(jsonb_build_object('key', k, 'label', label)) from req where not ok), '[]'),
    'missing_keys', coalesce((select array_agg(k) from req where not ok), '{}'),
    'recommended', coalesce((select jsonb_agg(jsonb_build_object('key', k, 'label', label)) from extra where not ok), '[]'),
    'percent', coalesce((select round(100.0 * (count(*) filter (where ok)) / nullif(count(*),0)) from (select ok from req union all select ok from extra) a), 0)
  );
$$;
revoke all on function private.player_readiness(text, text) from public, anon, authenticated;

-- Player saves their own details (public + private) in one call.
create or replace function public.skor_save_my_player_details(p_profile text, p jsonb)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare pp public.player_profiles%rowtype; ph text;
begin
  select * into pp from public.player_profiles where id = p_profile;
  if not found or pp.user_id is distinct from auth.uid()::text then raise exception 'You can only update your own profile'; end if;
  update public.player_profiles set
    institution = case when p ? 'institution' then nullif(trim(p->>'institution'),'') else institution end,
    department = case when p ? 'department' then nullif(trim(p->>'department'),'') else department end,
    study_level = case when p ? 'study_level' then nullif(trim(p->>'study_level'),'') else study_level end,
    state_of_origin = case when p ? 'state_of_origin' then nullif(trim(p->>'state_of_origin'),'') else state_of_origin end,
    updated_at = now()
  where id = p_profile;
  if p ? 'phone' then
    ph := regexp_replace(coalesce(p->>'phone',''), '[^0-9+]', '', 'g');
    if ph ~ '^0[789][01][0-9]{8}$' then ph := '+234' || substr(ph, 2); end if;
    if ph <> '' and ph !~ '^\+[1-9][0-9]{7,14}$' then raise exception 'Enter a valid phone number'; end if;
  end if;
  insert into public.player_private_details (profile_id, phone_e164, matric_number, emergency_contact_name, emergency_contact_phone, emergency_contact_relation)
  values (p_profile, nullif(ph,''), nullif(trim(p->>'matric_number'),''), nullif(trim(p->>'emergency_contact_name'),''), nullif(trim(p->>'emergency_contact_phone'),''), nullif(trim(p->>'emergency_contact_relation'),''))
  on conflict (profile_id) do update set
    phone_e164 = case when p ? 'phone' then nullif(ph,'') else public.player_private_details.phone_e164 end,
    matric_number = case when p ? 'matric_number' then nullif(trim(p->>'matric_number'),'') else public.player_private_details.matric_number end,
    emergency_contact_name = case when p ? 'emergency_contact_name' then nullif(trim(p->>'emergency_contact_name'),'') else public.player_private_details.emergency_contact_name end,
    emergency_contact_phone = case when p ? 'emergency_contact_phone' then nullif(trim(p->>'emergency_contact_phone'),'') else public.player_private_details.emergency_contact_phone end,
    emergency_contact_relation = case when p ? 'emergency_contact_relation' then nullif(trim(p->>'emergency_contact_relation'),'') else public.player_private_details.emergency_contact_relation end,
    updated_at = now();
  perform private.cert_release_for_profile(p_profile);
  return jsonb_build_object('saved', true, 'readiness', private.player_readiness(p_profile));
end $$;

create or replace function public.skor_my_private_details(p_profile text)
returns jsonb language sql stable security definer set search_path to '' as $$
  select to_jsonb(d) - 'profile_id' from public.player_private_details d join public.player_profiles pp on pp.id = d.profile_id
  where d.profile_id = p_profile and pp.user_id = auth.uid()::text;
$$;

-- Organiser: private details of players in their competition (eligibility checks, emergencies).
create or replace function public.skor_competition_player_contacts(p_tournament text)
returns jsonb language plpgsql stable security definer set search_path to '' as $$
begin
  if not private.cert_can_manage(p_tournament) then raise exception 'Only the organiser can see player contacts'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('profile_id', c.profile_id, 'name', c.player_name, 'team', c.team_name,
      'institution', pp.institution, 'department', pp.department, 'level', pp.study_level, 'matric_number', d.matric_number,
      'phone', d.phone_e164, 'emergency_contact', d.emergency_contact_name, 'emergency_phone', d.emergency_contact_phone, 'relation', d.emergency_contact_relation)
      order by c.team_name, c.player_name)
    from private.cert_players(p_tournament) c join public.player_profiles pp on pp.id = c.profile_id left join public.player_private_details d on d.profile_id = c.profile_id), '[]');
end $$;

-- 2. The note inside the box. Organisers can write their own; {first_name} {name} {team} {competition} {apps} {goals} {assists} {honour} are filled in.
alter table public.certificate_templates add column if not exists message text;
alter table public.certificates add column if not exists note text;
alter table public.certificates add column if not exists opened_at timestamptz;
alter table public.certificates add column if not exists open_count int not null default 0;

create or replace function private.cert_note(c public.certificates, p_message text)
returns text language plpgsql stable set search_path to '' as $$
declare fn text := split_part(trim(c.player_name), ' ', 1); s jsonb := c.stats; apps int := coalesce((c.stats->>'apps')::int,0);
  g int := coalesce((c.stats->>'goals')::int,0); a int := coalesce((c.stats->>'assists')::int,0); motm int := coalesce((c.stats->>'motm')::int,0);
  cs int := coalesce((c.stats->>'clean_sheets')::int,0); body text; moment text;
begin
  fn := initcap(fn);
  if coalesce(trim(p_message),'') <> '' then
    return replace(replace(replace(replace(replace(replace(replace(replace(p_message,
      '{first_name}', fn), '{name}', c.player_name), '{team}', coalesce(c.team_name,'your team')), '{competition}', c.competition_name),
      '{apps}', apps::text), '{goals}', g::text), '{assists}', a::text), '{honour}', coalesce(c.honour,''));
  end if;
  moment := case
    when g >= 3 and a >= 2 then g || ' goals and ' || a || ' assists — numbers your teammates will not forget'
    when g >= 2 then g || ' goals, each one a moment someone on the touchline is still talking about'
    when g = 1 then 'a goal that belongs to you forever'
    when a >= 2 then a || ' assists — the kind of unselfish football every team needs'
    when a = 1 then 'an assist that set up a moment of joy for your team'
    when cs >= 1 then cs || ' clean sheet' || case when cs > 1 then 's' else '' end || ', standing tall when it mattered most'
    when motm >= 1 then 'a Man of the Match performance'
    else 'every run, every tackle and every minute you gave for the shirt' end;
  body := case c.kind
    when 'champion' then 'Dear ' || fn || E',\n\nChampions. Say it slowly and let it sink in. You and ' || coalesce(c.team_name,'your team') || ' climbed to the top of the ' || c.competition_name || ', and nobody can ever take that away from you. Remember the early mornings, the sore legs and the belief you kept when it was hard. This is what it was all for.'
    when 'runner_up' then 'Dear ' || fn || E',\n\nYou went all the way to the final of the ' || c.competition_name || '. It hurts to come so close, but only the brave get that far. Hold your head high — the road you walked with ' || coalesce(c.team_name,'your team') || ' is one most players only dream about.'
    when 'third_place' then 'Dear ' || fn || E',\n\nA medal finish in the ' || c.competition_name || '. You picked yourselves up and finished strong with ' || coalesce(c.team_name,'your team') || ' — that says everything about your character.'
    when 'participation' then 'Dear ' || fn || E',\n\nYou stepped onto the pitch for ' || coalesce(c.team_name,'your team') || ' in the ' || c.competition_name || '. ' || apps || ' match' || case when apps = 1 then '' else 'es' end || ', and ' || moment || '. Win or lose, you showed up, you competed, and you made memories that will stay with you long after the final whistle.'
    else 'Dear ' || fn || E',\n\n' || coalesce(c.honour, 'This award') || '. Out of every player in the ' || c.competition_name || ', this one is yours. ' || initcap(left(moment,1)) || substr(moment,2) || '. Be proud of it — you earned every bit of it.' end;
  return body || E'\n\nThis certificate is your official record on SKOR. Keep it, share it, and let it remind you of what you are capable of. The next chapter starts now.\n\nWith pride,\n' || coalesce(nullif(c.organiser_name,''), 'The ' || c.competition_name || ' organisers') || ' & SKOR Africa';
end $$;

create or replace function private.cert_fill_note() returns trigger language plpgsql security definer set search_path to '' as $$
begin
  new.note := private.cert_note(new, (select message from public.certificate_templates where id = new.template_id));
  return new;
end $$;
drop trigger if exists trg_cert_note on public.certificates;
create trigger trg_cert_note before insert or update of stats, honour, template_id, player_name, team_name, kind on public.certificates
  for each row execute function private.cert_fill_note();

-- Add the note to what pages receive.
create or replace function private.cert_payload(r public.certificates) returns jsonb language sql stable security definer set search_path to '' as $$
  select jsonb_build_object(
    'id', r.id, 'code', r.code, 'status', r.status, 'revoked_reason', r.revoked_reason, 'kind', r.kind, 'honour', r.honour,
    'player_name', r.player_name, 'team_name', r.team_name, 'competition', r.competition_name, 'season', r.season_label, 'organiser', r.organiser_name,
    'stats', r.stats, 'issued_at', coalesce(r.released_at, r.issued_at), 'note', r.note, 'verify_url', 'https://skor.africa/certificate/' || r.code,
    'player', (select jsonb_build_object('slug', p.public_slug, 'photo', p.photo_url, 'verified', p.verification_status = 'verified', 'institution', p.institution, 'department', p.department) from public.player_profiles p where p.id = r.profile_id),
    'competition_info', (select jsonb_build_object('slug', t.slug, 'logo_url', t.logo_url, 'accent', t.accent_color, 'end_date', t.end_date, 'city', t.location_city, 'state', t.location_state) from public.tournaments t where t.id = r.tournament_id),
    'template', coalesce((select to_jsonb(ct) - 'created_by' from public.certificate_templates ct where ct.id = r.template_id),
                         (select to_jsonb(ct) - 'created_by' from public.certificate_templates ct where ct.id = '00000000-0000-4000-8000-00000000c001'))
  );
$$;

-- The player opens their gift box: owner only, records the first unboxing.
create or replace function public.skor_cert_open(p_id uuid)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare r public.certificates%rowtype; first boolean;
begin
  select c.* into r from public.certificates c join public.player_profiles pp on pp.id = c.profile_id where c.id = p_id and pp.user_id = auth.uid()::text;
  if not found then raise exception 'Certificate not found'; end if;
  if r.status = 'awaiting_profile' then return jsonb_build_object('status', 'awaiting_profile', 'readiness', private.player_readiness(r.profile_id, r.tournament_id)); end if;
  first := r.opened_at is null;
  update public.certificates set opened_at = coalesce(opened_at, now()), open_count = open_count + 1 where id = p_id;
  return private.cert_payload(r) || jsonb_build_object('first_open', first);
end $$;

-- Readiness now takes the competition's extra requirements into account.
create or replace function private.cert_release_for_profile(p_profile text)
returns int language plpgsql security definer set search_path to '' as $$
declare rd jsonb; n int := 0; r record;
begin
  for r in select id, tournament_id, competition_name from public.certificates where profile_id = p_profile and status = 'awaiting_profile' loop
    rd := private.player_readiness(p_profile, r.tournament_id);
    if (rd->>'ready')::boolean then
      update public.certificates set status = 'issued', missing = '{}', released_at = now(), updated_at = now() where id = r.id;
      n := n + 1;
      perform private.cert_notify(p_profile, 'certificate_ready', 'Your certificate has arrived 🎁', 'Thanks for completing your profile. Your ' || r.competition_name || ' certificate is boxed and waiting for you to open it.', '/certificates/' || r.id, r.id::text);
    else
      update public.certificates set missing = array(select jsonb_array_elements_text(rd->'missing_keys')), updated_at = now() where id = r.id;
    end if;
  end loop;
  return n;
end $$;

-- 3. Framed hard copies.
create table if not exists public.cert_print_products (
  code text primary key,
  name text not null,
  description text,
  size text not null,
  finish text not null,
  price_minor int not null check (price_minor > 0),
  currency text not null default 'NGN',
  image_url text,
  is_active boolean not null default true,
  sort int not null default 0
);
alter table public.cert_print_products enable row level security;
revoke all on public.cert_print_products from anon, authenticated;
insert into public.cert_print_products (code, name, description, size, finish, price_minor, sort) values
 ('a4_print', 'A4 premium print', 'Heavy 300gsm card, rolled in a gift tube', 'A4', 'print', 500000, 1),
 ('a4_black', 'A4 framed — Classic black', 'Matte black frame with glass front and wall hook', 'A4', 'black_frame', 1500000, 2),
 ('a4_gold', 'A4 framed — Gold', 'Gold frame with cream mount, gift-boxed', 'A4', 'gold_frame', 2000000, 3),
 ('a3_premium', 'A3 framed — Premium wood', 'Large A3 in a solid wood frame with mount, gift-boxed', 'A3', 'wood_frame', 3500000, 4)
on conflict (code) do nothing;

create table if not exists public.cert_print_orders (
  id uuid primary key default gen_random_uuid(),
  order_no text not null unique,
  certificate_id uuid not null references public.certificates(id),
  user_id uuid not null,
  product_code text not null references public.cert_print_products(code),
  quantity int not null default 1 check (quantity between 1 and 20),
  unit_minor int not null,
  delivery_method text not null check (delivery_method in ('delivery','pickup')),
  delivery_fee_minor int not null default 0,
  total_minor int not null,
  currency text not null default 'NGN',
  recipient_name text not null,
  phone text not null,
  address text,
  city text,
  state text,
  gift_message text,
  status text not null default 'pending_payment' check (status in ('pending_payment','paid','printing','ready_for_pickup','shipped','delivered','cancelled','refunded')),
  paystack_reference text unique,
  paid_at timestamptz,
  tracking_note text,
  organiser_share_minor int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists cert_print_orders_user_idx on public.cert_print_orders(user_id);
create index if not exists cert_print_orders_status_idx on public.cert_print_orders(status);
alter table public.cert_print_orders enable row level security;
revoke all on public.cert_print_orders from anon, authenticated;

alter table public.tournaments add column if not exists print_commission_percent int not null default 10 check (print_commission_percent between 0 and 50);

create or replace function public.skor_cert_print_catalog()
returns jsonb language sql stable security definer set search_path to '' as $$
  select jsonb_build_object(
    'products', coalesce((select jsonb_agg(to_jsonb(p) order by p.sort) from public.cert_print_products p where p.is_active), '[]'),
    'delivery', jsonb_build_object('pickup_minor', 0, 'south_west_minor', 300000, 'other_states_minor', 500000,
       'south_west_states', jsonb_build_array('Lagos','Ogun','Oyo','Osun','Ondo','Ekiti'),
       'pickup_note', 'Collect from the competition organiser at the venue', 'days', '5–10 working days'));
$$;

-- Anyone signed in (player, parent, coach, fan) can order a framed copy of an issued certificate. Price is set here, never by the browser.
create or replace function public.skor_cert_print_order_create(p jsonb)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare c public.certificates%rowtype; pr public.cert_print_products%rowtype; q int := greatest(1, coalesce((p->>'quantity')::int, 1));
  m text := coalesce(p->>'delivery_method','delivery'); fee int := 0; st text := initcap(trim(coalesce(p->>'state',''))); tot int; o public.cert_print_orders%rowtype; pct int; ph text;
begin
  if auth.uid() is null then raise exception 'Sign in to order'; end if;
  select * into c from public.certificates where (id::text = p->>'certificate_id' or code = upper(trim(coalesce(p->>'code','')))) and status = 'issued';
  if not found then raise exception 'Certificate not found'; end if;
  select * into pr from public.cert_print_products where code = p->>'product_code' and is_active;
  if not found then raise exception 'Choose a frame'; end if;
  if q > 20 then raise exception 'Maximum 20 copies per order'; end if;
  if coalesce(trim(p->>'recipient_name'),'') = '' then raise exception 'Enter the name of the person receiving it'; end if;
  ph := regexp_replace(coalesce(p->>'phone',''), '[^0-9+]', '', 'g');
  if ph ~ '^0[789][01][0-9]{8}$' then ph := '+234' || substr(ph, 2); end if;
  if ph !~ '^\+[1-9][0-9]{7,14}$' then raise exception 'Enter a valid phone number'; end if;
  if m = 'delivery' then
    if coalesce(trim(p->>'address'),'') = '' or st = '' then raise exception 'Enter the delivery address and state'; end if;
    fee := case when st in ('Lagos','Ogun','Oyo','Osun','Ondo','Ekiti') then 300000 else 500000 end;
  elsif m <> 'pickup' then raise exception 'Choose delivery or pickup';
  end if;
  tot := pr.price_minor * q + fee;
  select print_commission_percent into pct from public.tournaments where id = c.tournament_id;
  insert into public.cert_print_orders (order_no, certificate_id, user_id, product_code, quantity, unit_minor, delivery_method, delivery_fee_minor, total_minor,
    recipient_name, phone, address, city, state, gift_message, organiser_share_minor)
  values ('SKP-' || to_char(now(),'YYMMDD') || '-' || upper(substr(md5(random()::text), 1, 5)), c.id, auth.uid(), pr.code, q, pr.price_minor, m, fee, tot,
    trim(p->>'recipient_name'), ph, nullif(trim(p->>'address'),''), nullif(trim(p->>'city'),''), nullif(st,''), nullif(left(trim(p->>'gift_message'), 300),''),
    (pr.price_minor * q * coalesce(pct,0)) / 100)
  returning * into o;
  return to_jsonb(o) || jsonb_build_object('product', pr.name, 'certificate', c.player_name || ' — ' || c.competition_name);
end $$;

create or replace function public.skor_my_print_orders()
returns jsonb language sql stable security definer set search_path to '' as $$
  select coalesce(jsonb_agg(to_jsonb(o) || jsonb_build_object('product', p.name, 'player', c.player_name, 'competition', c.competition_name, 'code', c.code) order by o.created_at desc), '[]')
  from public.cert_print_orders o join public.cert_print_products p on p.code = o.product_code join public.certificates c on c.id = o.certificate_id
  where o.user_id = auth.uid();
$$;

-- Called only by the Paystack webhook (service role) after Paystack confirms the charge.
create or replace function public.skor_cert_print_mark_paid(p_order uuid, p_reference text, p_amount_minor int, p_paid_at timestamptz)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare o public.cert_print_orders%rowtype;
begin
  select * into o from public.cert_print_orders where id = p_order for update;
  if not found then return jsonb_build_object('status','unmatched'); end if;
  if o.status <> 'pending_payment' then return jsonb_build_object('status','already_processed'); end if;
  if p_amount_minor <> o.total_minor then return jsonb_build_object('status','amount_mismatch'); end if;
  update public.cert_print_orders set status = 'paid', paystack_reference = p_reference, paid_at = coalesce(p_paid_at, now()), updated_at = now() where id = o.id;
  insert into public.app_notifications (user_id, type, title, body, action_url, entity_type, entity_id, metadata)
  values (o.user_id, 'print_order_paid', 'Your framed certificate is on its way to the printer', 'Order ' || o.order_no || ' is paid. We will message you when it is ready.', '/certificates/orders', 'print_order', o.id::text, '{}');
  return jsonb_build_object('status','processed','order_no', o.order_no);
end $$;

-- Admin fulfilment queue.
create or replace function public.skor_admin_print_orders(p_status text default null)
returns jsonb language plpgsql stable security definer set search_path to '' as $$
begin
  if not private.current_user_is_admin() then raise exception 'Admin access required'; end if;
  return coalesce((select jsonb_agg(to_jsonb(o) || jsonb_build_object('product', p.name, 'size', p.size, 'finish', p.finish, 'certificate', private.cert_payload(c)) order by o.paid_at nulls last, o.created_at)
    from public.cert_print_orders o join public.cert_print_products p on p.code = o.product_code join public.certificates c on c.id = o.certificate_id
    where (p_status is null and o.status not in ('pending_payment','cancelled')) or o.status = p_status), '[]');
end $$;

create or replace function public.skor_admin_print_order_update(p_id uuid, p_status text, p_note text)
returns void language plpgsql security definer set search_path to '' as $$
declare o public.cert_print_orders%rowtype;
begin
  if not private.current_user_is_admin() then raise exception 'Admin access required'; end if;
  if p_status not in ('printing','ready_for_pickup','shipped','delivered','cancelled','refunded') then raise exception 'Unknown status'; end if;
  update public.cert_print_orders set status = p_status, tracking_note = coalesce(nullif(trim(p_note),''), tracking_note), updated_at = now() where id = p_id returning * into o;
  if not found then raise exception 'Order not found'; end if;
  insert into public.app_notifications (user_id, type, title, body, action_url, entity_type, entity_id, metadata)
  values (o.user_id, 'print_order_' || p_status, 'Framed certificate: ' || replace(p_status,'_',' '),
    'Order ' || o.order_no || coalesce(' — ' || nullif(trim(p_note),''), '') || '.', '/certificates/orders', 'print_order', o.id::text, '{}');
end $$;

-- Organiser: what their competition earned from prints.
create or replace function public.skor_cert_print_earnings(p_tournament text)
returns jsonb language plpgsql stable security definer set search_path to '' as $$
begin
  if not private.cert_can_manage(p_tournament) then raise exception 'Only the organiser can see this'; end if;
  return (select jsonb_build_object('orders', count(*), 'copies', coalesce(sum(o.quantity),0), 'sales_minor', coalesce(sum(o.total_minor - o.delivery_fee_minor),0), 'your_share_minor', coalesce(sum(o.organiser_share_minor),0),
      'commission_percent', (select print_commission_percent from public.tournaments where id = p_tournament))
    from public.cert_print_orders o join public.certificates c on c.id = o.certificate_id
    where c.tournament_id = p_tournament and o.status not in ('pending_payment','cancelled','refunded'));
end $$;

revoke all on function private.cert_note(public.certificates, text), private.cert_fill_note() from public, anon, authenticated;
revoke all on function public.skor_save_my_player_details(text, jsonb), public.skor_my_private_details(text), public.skor_competition_player_contacts(text),
  public.skor_cert_open(uuid), public.skor_cert_print_order_create(jsonb), public.skor_my_print_orders(), public.skor_admin_print_orders(text),
  public.skor_admin_print_order_update(uuid, text, text), public.skor_cert_print_earnings(text) from public, anon;
grant execute on function public.skor_save_my_player_details(text, jsonb), public.skor_my_private_details(text), public.skor_competition_player_contacts(text),
  public.skor_cert_open(uuid), public.skor_cert_print_order_create(jsonb), public.skor_my_print_orders(), public.skor_admin_print_orders(text),
  public.skor_admin_print_order_update(uuid, text, text), public.skor_cert_print_earnings(text) to authenticated;
revoke all on function public.skor_cert_print_catalog() from public;
grant execute on function public.skor_cert_print_catalog() to anon, authenticated;
revoke all on function public.skor_cert_print_mark_paid(uuid, text, int, timestamptz) from public, anon, authenticated;
grant execute on function public.skor_cert_print_mark_paid(uuid, text, int, timestamptz) to service_role;;
