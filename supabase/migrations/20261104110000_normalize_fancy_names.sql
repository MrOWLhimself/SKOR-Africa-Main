-- Names typed with "fancy" Unicode letters (𝐎𝐋𝐔𝐅𝐄𝐌𝐈, 𝘿𝘼𝙉𝙄𝙀𝙇, ｆｕｌｌ-width) show on phones but are blank in PDFs,
-- search and sorting. NFKC turns them into ordinary letters (OLUFEMI DANIEL). Normalise on every save and fix existing rows.

create or replace function private.normalize_name_columns()
returns trigger language plpgsql set search_path to '' as $$
declare c text; j jsonb := to_jsonb(new); v text; changed boolean := false;
begin
  foreach c in array tg_argv loop
    v := j->>c;
    if v is not null and v is distinct from normalize(v, NFKC) then
      j := jsonb_set(j, array[c], to_jsonb(btrim(regexp_replace(normalize(v, NFKC), '\s+', ' ', 'g'))));
      changed := true;
    end if;
  end loop;
  if changed then new := jsonb_populate_record(new, j); end if;
  return new;
end $$;

drop trigger if exists trg_00_normalize_names on public.tournament_players;
create trigger trg_00_normalize_names before insert or update of display_name on public.tournament_players
  for each row execute function private.normalize_name_columns('display_name');
drop trigger if exists trg_00_normalize_names on public.team_players;
create trigger trg_00_normalize_names before insert or update of display_name on public.team_players
  for each row execute function private.normalize_name_columns('display_name');
drop trigger if exists trg_00_normalize_names on public.player_profiles;
create trigger trg_00_normalize_names before insert or update of full_name, nickname on public.player_profiles
  for each row execute function private.normalize_name_columns('full_name', 'nickname');
drop trigger if exists trg_00_normalize_names on public.profiles;
create trigger trg_00_normalize_names before insert or update of full_name on public.profiles
  for each row execute function private.normalize_name_columns('full_name');
drop trigger if exists trg_00_normalize_names on public.match_lineup_players;
create trigger trg_00_normalize_names before insert or update of display_name on public.match_lineup_players
  for each row execute function private.normalize_name_columns('display_name');
drop trigger if exists trg_00_normalize_names on public.match_events;
create trigger trg_00_normalize_names before insert or update of player_name, related_player_name on public.match_events
  for each row execute function private.normalize_name_columns('player_name', 'related_player_name');
drop trigger if exists trg_00_normalize_names on public.player_match_records;
create trigger trg_00_normalize_names before insert or update of player_name on public.player_match_records
  for each row execute function private.normalize_name_columns('player_name');
drop trigger if exists trg_00_normalize_names on public.teams;
create trigger trg_00_normalize_names before insert or update of name, captain_name, coach_name on public.teams
  for each row execute function private.normalize_name_columns('name', 'captain_name', 'coach_name');

-- Fix existing rows (the triggers above do the cleaning).
update public.tournament_players set display_name = display_name where display_name is distinct from normalize(display_name, NFKC);
update public.team_players set display_name = display_name where display_name is distinct from normalize(display_name, NFKC);
update public.player_profiles set full_name = full_name, nickname = nickname where full_name is distinct from normalize(full_name, NFKC) or nickname is distinct from normalize(nickname, NFKC);
update public.match_lineup_players set display_name = display_name where display_name is distinct from normalize(display_name, NFKC);
update public.player_match_records set player_name = player_name where player_name is distinct from normalize(player_name, NFKC);
