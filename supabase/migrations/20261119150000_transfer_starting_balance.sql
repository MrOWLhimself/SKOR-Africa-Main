-- v315: changing the starting balance now adjusts wallets that already exist, and team managers can see their
-- club's wallet. Safe to re-run.
-- Found in IHFL Season 6: transfers were switched on with the default 1,000, the organiser changed the starting balance
-- to 2,000 three minutes later, but existing wallets stayed on 1,000.

-- Starting-balance entries already given to a wallet (the first allocation plus any later adjustments).
create or replace function private.transfer_start_given(p_tournament text, p_club text) returns bigint
language sql stable security definer set search_path to '' as $$
  select coalesce(sum(amount), 0)::bigint from public.tournament_credit_ledger
  where tournament_id = p_tournament and club_id = p_club and (entry_type = 'starting_allocation' or source_type = 'starting_balance');
$$;

-- Bring every wallet in a competition up (or down) to the current starting balance.
create or replace function private.transfer_apply_starting_balance(p_tournament text, p_actor uuid default null) returns int
language plpgsql security definer set search_path to '' as $$
declare s public.tournament_transfer_settings; w record; diff bigint; n int := 0;
begin
  select * into s from public.tournament_transfer_settings where tournament_id = p_tournament;
  if s.tournament_id is null then return 0; end if;
  for w in select club_id from public.tournament_club_wallets where tournament_id = p_tournament loop
    diff := s.starting_balance - private.transfer_start_given(p_tournament, w.club_id);
    if diff <> 0 then
      begin
        perform private.transfer_wallet_apply(p_tournament, w.club_id, diff, 'manual_adjustment', 'starting_balance',
          p_tournament || '@' || floor(extract(epoch from clock_timestamp()) * 1000)::text || ':' || w.club_id, 'adjust',
          format('Starting balance set to %s: %s%s', to_char(s.starting_balance, 'FM999,999,990'), case when diff > 0 then '+' else '' end, to_char(diff, 'FM999,999,990')), p_actor);
        n := n + 1;
      exception when others then raise notice 'starting balance not adjusted for %: %', w.club_id, sqlerrm; -- e.g. credits reserved for a bid
      end;
    end if;
  end loop;
  return n;
end $$;

-- Saving the rules applies a new starting balance to existing wallets.
do $$
declare v text;
begin
  v := pg_get_functiondef('public.update_tournament_transfer_settings_v1(text,bigint,bigint,bigint,bigint,bigint,integer,integer,bigint,numeric,boolean,boolean)'::regprocedure);
  if position('transfer_apply_starting_balance' in v) = 0 then
    -- whitespace-insensitive, so line endings changed by copy/paste do not matter
    v := regexp_replace(v, 'returning\s+\*\s+into\s+s\s*;\s*return\s+to_jsonb\(s\)\s*;',
      'returning * into s; perform private.transfer_apply_starting_balance(p_tournament_id, auth.uid()); return to_jsonb(s);');
    if position('transfer_apply_starting_balance' in v) = 0 then raise exception 'update_tournament_transfer_settings_v1 has changed; not patched'; end if;
    execute v;
  end if;
end $$;

-- Fix existing competitions now (IHFL Season 6: +1,000 for each club).
select t.name, private.transfer_apply_starting_balance(s.tournament_id) as wallets_adjusted
from public.tournament_transfer_settings s join public.tournaments t on t.id = s.tournament_id where s.enabled;

-- Team managers (not only club managers) can see their club's wallet and credit history.
create or replace function private.transfer_can_see_wallet(p_tournament text, p_club text) returns boolean
language sql stable security definer set search_path to '' as $$
  select coalesce(private.current_user_is_admin(), false) or coalesce(private.can_manage_tournament(p_tournament), false) or coalesce(private.can_manage_club(p_club), false)
    or exists (select 1 from public.teams t where t.tournament_id = p_tournament and t.club_id = p_club
      and (t.manager_user_id = auth.uid()::text or lower(t.manager_email) = lower(nullif(auth.jwt()->>'email', ''))));
$$;
drop policy if exists transfer_wallets_scoped_read on public.tournament_club_wallets;
create policy transfer_wallets_scoped_read on public.tournament_club_wallets for select to authenticated using (private.transfer_can_see_wallet(tournament_id, club_id));
drop policy if exists transfer_ledger_scoped_read on public.tournament_credit_ledger;
create policy transfer_ledger_scoped_read on public.tournament_credit_ledger for select to authenticated using (private.transfer_can_see_wallet(tournament_id, club_id));

-- Check: IHFL Season 6 wallets (each should be 2,000 plus its match rewards).
select coalesce(c.name, w.club_id) as club, w.balance, w.reserved_balance from public.tournament_club_wallets w left join public.clubs c on c.id = w.club_id
where w.tournament_id = 'f83b5470-8da8-4192-a4e1-da641a5fcd87' order by w.balance desc;
