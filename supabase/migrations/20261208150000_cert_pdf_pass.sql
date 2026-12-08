-- v345: paid print-ready PDF for certificates. Safe to re-run.
-- The certificate image stays free. The A4 PDF costs a one-off fee (₦2,000) and then downloads freely for 7 days;
-- after that a new pass is needed. The pass belongs to the person who paid, for that one certificate.
-- The competition's organisers (and SKOR admins) download PDFs free, so they can print for award nights.
-- Payment runs through the cert-pdf-checkout edge function (Paystack), which marks the pass paid after Paystack confirms it.

create table if not exists public.cert_pdf_passes (
  id uuid primary key default gen_random_uuid(),
  certificate_id uuid not null references public.certificates(id) on delete cascade,
  user_id uuid not null,
  amount_minor int not null check (amount_minor > 0),
  currency text not null default 'NGN',
  status text not null default 'pending' check (status in ('pending', 'paid', 'cancelled')),
  paystack_reference text not null unique,
  paid_at timestamptz,
  expires_at timestamptz,
  organiser_share_minor int not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists cert_pdf_passes_user_cert_idx on public.cert_pdf_passes (user_id, certificate_id, status);
alter table public.cert_pdf_passes enable row level security; -- no policies: only through the functions below
revoke all on public.cert_pdf_passes from anon, authenticated;

-- Price and length of a pass. Change them here.
create or replace function private.cert_pdf_terms() returns jsonb
language sql immutable set search_path to '' as $$
  select jsonb_build_object('price_minor', 200000, 'currency', 'NGN', 'days', 7);
$$;

-- Can the signed-in user download the PDF of this certificate right now?
create or replace function public.skor_cert_pdf_access(p_code text) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare c public.certificates%rowtype; t jsonb := private.cert_pdf_terms(); until timestamptz; free boolean := false;
begin
  select * into c from public.certificates where code = upper(trim(coalesce(p_code, ''))) and status = 'issued';
  if not found then raise exception 'Certificate not found'; end if;
  if auth.uid() is not null then
    free := coalesce(private.current_user_is_admin(), false) or coalesce(private.can_manage_tournament(c.tournament_id), false);
    select max(expires_at) into until from public.cert_pdf_passes
     where certificate_id = c.id and user_id = auth.uid() and status = 'paid' and expires_at > now();
  end if;
  return t || jsonb_build_object('signed_in', auth.uid() is not null, 'free', free, 'active', free or until is not null, 'expires_at', until);
end $$;

-- Start a pass: creates the pending row and returns the reference and amount for Paystack. Price is set here, never by the browser.
create or replace function public.skor_cert_pdf_pass_create(p_code text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare c public.certificates%rowtype; t jsonb := private.cert_pdf_terms(); pct int; ref text; pid uuid;
begin
  if auth.uid() is null then raise exception 'Sign in to buy the PDF'; end if;
  select * into c from public.certificates where code = upper(trim(coalesce(p_code, ''))) and status = 'issued';
  if not found then raise exception 'Certificate not found'; end if;
  if exists (select 1 from public.cert_pdf_passes where certificate_id = c.id and user_id = auth.uid() and status = 'paid' and expires_at > now()) then
    raise exception 'Your PDF download is already unlocked';
  end if;
  update public.cert_pdf_passes set status = 'cancelled' where certificate_id = c.id and user_id = auth.uid() and status = 'pending';
  select print_commission_percent into pct from public.tournaments where id = c.tournament_id;
  ref := 'SKPDF-' || to_char(now(), 'YYMMDD') || '-' || upper(substr(md5(gen_random_uuid()::text), 1, 10));
  insert into public.cert_pdf_passes (certificate_id, user_id, amount_minor, currency, paystack_reference, organiser_share_minor)
  values (c.id, auth.uid(), (t->>'price_minor')::int, t->>'currency', ref, ((t->>'price_minor')::int * coalesce(pct, 0)) / 100)
  returning id into pid;
  return jsonb_build_object('pass_id', pid, 'reference', ref, 'amount_minor', (t->>'price_minor')::int, 'currency', t->>'currency', 'days', (t->>'days')::int,
    'certificate', c.player_name || ' · ' || c.competition_name);
end $$;

-- Called only by the cert-pdf-checkout edge function (service role) after Paystack confirms the charge.
create or replace function public.skor_cert_pdf_mark_paid(p_reference text, p_amount_minor int, p_paid_at timestamptz) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare p public.cert_pdf_passes%rowtype; c public.certificates%rowtype; paid timestamptz := coalesce(p_paid_at, now());
begin
  select * into p from public.cert_pdf_passes where paystack_reference = p_reference for update;
  if not found then return jsonb_build_object('status', 'unmatched'); end if;
  if p.status = 'paid' then return jsonb_build_object('status', 'already_processed', 'expires_at', p.expires_at); end if;
  if p_amount_minor <> p.amount_minor then return jsonb_build_object('status', 'amount_mismatch'); end if;
  -- A pass runs for 7 days from when it was paid (or from now if the payment is confirmed late).
  update public.cert_pdf_passes set status = 'paid', paid_at = paid,
    expires_at = greatest(paid, now() - interval '1 hour') + make_interval(days => (private.cert_pdf_terms()->>'days')::int)
  where id = p.id returning * into p;
  select * into c from public.certificates where id = p.certificate_id;
  insert into public.app_notifications (user_id, type, title, body, action_url, entity_type, entity_id, metadata)
  values (p.user_id, 'cert_pdf_paid', 'Your certificate PDF is unlocked',
    'Download it as often as you like until ' || to_char(p.expires_at at time zone 'Africa/Lagos', 'Dy DD Mon, HH24:MI') || '.',
    '/certificate/' || c.code, 'certificate', c.id::text, jsonb_build_object('delivery_key', 'cert-pdf-paid:' || p.id));
  return jsonb_build_object('status', 'processed', 'expires_at', p.expires_at, 'code', c.code);
end $$;

-- Admin: PDF pass sales (for the revenue report and organiser shares).
create or replace function public.skor_admin_cert_pdf_sales(p_days int default 30) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
begin
  if not coalesce(private.current_user_is_admin(), false) then raise exception 'Admin access required'; end if;
  return (select jsonb_build_object('passes', count(*), 'revenue_minor', coalesce(sum(p.amount_minor), 0), 'organiser_share_minor', coalesce(sum(p.organiser_share_minor), 0))
          from public.cert_pdf_passes p where p.status = 'paid' and p.paid_at > now() - make_interval(days => greatest(1, coalesce(p_days, 30))));
end $$;

revoke all on function private.cert_pdf_terms() from public, anon;
grant execute on function private.cert_pdf_terms() to authenticated, service_role;
revoke execute on function public.skor_cert_pdf_access(text) from public;
revoke execute on function public.skor_cert_pdf_pass_create(text) from public, anon;
revoke execute on function public.skor_cert_pdf_mark_paid(text, int, timestamptz) from public, anon, authenticated;
revoke execute on function public.skor_admin_cert_pdf_sales(int) from public, anon;
grant execute on function public.skor_cert_pdf_access(text) to anon, authenticated;
grant execute on function public.skor_cert_pdf_pass_create(text) to authenticated;
grant execute on function public.skor_cert_pdf_mark_paid(text, int, timestamptz) to service_role;
grant execute on function public.skor_admin_cert_pdf_sales(int) to authenticated;

-- Check: every value should be true.
select to_regclass('public.cert_pdf_passes') is not null as passes_table,
  to_regprocedure('public.skor_cert_pdf_access(text)') is not null as access_function,
  to_regprocedure('public.skor_cert_pdf_pass_create(text)') is not null as checkout_function,
  not has_function_privilege('authenticated', 'public.skor_cert_pdf_mark_paid(text,int,timestamptz)', 'execute') as only_server_can_mark_paid;
