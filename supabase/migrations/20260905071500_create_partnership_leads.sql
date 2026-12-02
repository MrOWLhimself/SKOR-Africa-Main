create table if not exists public.partnership_leads (
  id uuid primary key default gen_random_uuid(),
  company_name text not null check (char_length(company_name) between 2 and 160),
  contact_name text not null check (char_length(contact_name) between 2 and 120),
  work_email text not null check (char_length(work_email) between 5 and 254 and position('@' in work_email) > 1),
  phone text check (phone is null or char_length(phone) between 7 and 40),
  organization_type text not null default 'brand' check (organization_type in ('brand','agency','foundation','media','sports_body','other')),
  marketing_goal text not null check (marketing_goal in ('visibility','sales','leads','product_trial','community_impact','content','other')),
  budget_range text check (budget_range is null or budget_range in ('under_1m','1m_5m','5m_15m','15m_50m','50m_plus','discuss')),
  partnership_interest text not null check (partnership_interest in ('platform','competition','match','content','fan_engagement','data','custom')),
  message text not null check (char_length(message) between 20 and 3000),
  source_path text not null default '/partnerships' check (char_length(source_path) <= 300),
  status text not null default 'new' check (status in ('new','contacted','qualified','proposal','won','lost','archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.partnership_leads enable row level security;
revoke all on table public.partnership_leads from anon, authenticated;
grant insert on table public.partnership_leads to anon, authenticated;

drop policy if exists "public_can_submit_partnership_leads" on public.partnership_leads;
create policy "public_can_submit_partnership_leads"
on public.partnership_leads for insert to anon, authenticated
with check (
  status = 'new'
  and source_path = '/partnerships'
  and created_at > now() - interval '5 minutes'
  and updated_at > now() - interval '5 minutes'
);

create index if not exists partnership_leads_status_created_idx
on public.partnership_leads (status, created_at desc);

comment on table public.partnership_leads is
'Commercial partnership enquiries submitted through the public SKOR Africa partnership page.';
