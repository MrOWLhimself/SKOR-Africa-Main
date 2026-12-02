create table if not exists public.game_institution_public_claims (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references public.multi_sport_games(id) on delete cascade,
  institution_id uuid not null references public.game_institutions(id) on delete cascade,
  email text not null,
  full_name text not null,
  title text not null,
  phone text,
  note text,
  status text not null default 'email_pending',
  linked_user_id uuid,
  linked_claim_request_id uuid references public.game_institution_claim_requests(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  email_verified_at timestamptz,
  unique (game_id, institution_id, email)
);

alter table public.game_institution_public_claims enable row level security;
revoke all on public.game_institution_public_claims from anon, authenticated;

create index if not exists game_institution_public_claims_email_idx
on public.game_institution_public_claims (lower(email));

create or replace function public.claim_my_gatig_school_registration()
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_uid uuid := auth.uid();
  v_email text := lower(coalesce(auth.jwt()->>'email',''));
  v_stage public.game_institution_public_claims%rowtype;
  v_claim public.game_institution_claim_requests%rowtype;
begin
  if v_uid is null then raise exception 'Authentication required'; end if;
  if v_email = '' then raise exception 'Verified email is required'; end if;

  select * into v_stage
  from public.game_institution_public_claims
  where lower(email)=v_email
    and status in ('email_pending','linked')
  order by created_at desc
  limit 1;

  if not found then
    return jsonb_build_object('linked', false, 'reason', 'no_pending_school_registration');
  end if;

  insert into public.game_institution_claim_requests(
    game_id,institution_id,user_id,full_name,title,phone,note,status,created_at,updated_at
  ) values (
    v_stage.game_id,v_stage.institution_id,v_uid,v_stage.full_name,v_stage.title,v_stage.phone,v_stage.note,'pending',now(),now()
  )
  on conflict (game_id,institution_id,user_id)
  do update set
    full_name=excluded.full_name,
    title=excluded.title,
    phone=excluded.phone,
    note=excluded.note,
    updated_at=now()
  returning * into v_claim;

  update public.game_institution_public_claims
  set status='linked',linked_user_id=v_uid,linked_claim_request_id=v_claim.id,email_verified_at=coalesce(email_verified_at,now()),updated_at=now()
  where id=v_stage.id;

  return jsonb_build_object('linked', true, 'claim_id', v_claim.id, 'status', v_claim.status, 'institution_id', v_claim.institution_id);
end;
$$;

revoke all on function public.claim_my_gatig_school_registration() from public, anon;
grant execute on function public.claim_my_gatig_school_registration() to authenticated;
