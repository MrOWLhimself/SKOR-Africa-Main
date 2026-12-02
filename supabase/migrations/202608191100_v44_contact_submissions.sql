create table if not exists public.contact_submissions (
 id uuid primary key default gen_random_uuid(),
 name text not null,
 email text not null,
 phone text,
 country_code char(2),
 organisation text,
 subject text not null,
 message text not null,
 status text not null default 'received',
 ip_hash text,
 user_agent text,
 email_delivered boolean not null default false,
 email_delivery_error text,
 assigned_to uuid,
 internal_notes text,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create index if not exists contact_submissions_created_idx on public.contact_submissions(created_at desc);
create index if not exists contact_submissions_status_idx on public.contact_submissions(status,created_at desc);
create index if not exists contact_submissions_rate_limit_idx on public.contact_submissions(ip_hash,created_at desc);
alter table public.contact_submissions enable row level security;
revoke all on public.contact_submissions from anon,authenticated;
grant all on public.contact_submissions to service_role;
