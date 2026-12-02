-- Cover Phase Four foreign keys used by joins and delete checks.

create index if not exists manager_transfer_listings_seller_club_idx
  on public.manager_transfer_listings(seller_club_id);
create index if not exists manager_transfer_listings_buyer_club_idx
  on public.manager_transfer_listings(buyer_club_id) where buyer_club_id is not null;
create index if not exists manager_transfer_transactions_buying_club_idx
  on public.manager_transfer_transactions(buying_club_id, completed_at desc);
create index if not exists manager_contract_actions_player_idx
  on public.manager_contract_actions(player_id, created_at desc);
