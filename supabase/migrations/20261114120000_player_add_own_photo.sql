-- Players without a photo must add one before they can share or download their player / competition card.
-- skor_add_my_player_photo(url): sets the photo on the signed-in player's profile(s) and competition registrations,
-- ONLY where there is no photo yet. An existing photo (already checked by organisers and used at the gate) cannot be
-- replaced this way, so nobody can swap in someone else's face on an approved pass.
-- The URL must be a file this user uploaded to SKOR's own storage (uploads/<user id>/...).
create or replace function public.skor_add_my_player_photo(p_url text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare uid uuid := auth.uid(); prefix text; n_profiles int := 0; n_regs int := 0;
begin
  if uid is null then raise exception 'Sign in to add your photo' using errcode = '42501'; end if;
  prefix := 'https://cqnvtzzenifzeojeotcx.supabase.co/storage/v1/object/public/uploads/' || uid::text || '/';
  if p_url is null or left(p_url, length(prefix)) <> prefix or p_url ~ '\.\.' then
    raise exception 'Upload the photo from this page' using errcode = '22023';
  end if;

  update public.tournament_players tp set photo_url = p_url
   where private.player_account_id(tp) = uid and nullif(trim(coalesce(tp.photo_url, '')), '') is null;
  get diagnostics n_regs = row_count;

  update public.player_profiles pp set photo_url = p_url
   where nullif(trim(coalesce(pp.photo_url, '')), '') is null
     and (pp.user_id::text = uid::text
          or pp.id::text in (select tp.profile_id::text from public.tournament_players tp where private.player_account_id(tp) = uid));
  get diagnostics n_profiles = row_count;

  if n_regs + n_profiles = 0 then raise exception 'Your photo is already set. Ask your club or organiser to change it.'; end if;
  return jsonb_build_object('photo_url', p_url, 'profiles', n_profiles, 'registrations', n_regs);
end $$;
grant execute on function public.skor_add_my_player_photo(text) to authenticated;
revoke execute on function public.skor_add_my_player_photo(text) from anon, public;

-- Approved squads stay locked, except that a MISSING photo may be filled in (replacing an existing photo is still blocked).
do $$ declare d text; o text; begin
  d := pg_get_functiondef('private.approved_squad_guard_v182()'::regprocedure);
  if position('missing photo may be added' in d) > 0 then return; end if;
  o := $o$if (to_jsonb(new)-stat_cols) is distinct from (to_jsonb(old)-stat_cols) then raise exception 'This squad is approved and locked. Contact the organiser.'; end if;$o$;
  if position(o in d) = 0 then raise exception 'squad guard check not found'; end if;
  d := replace(d, o, $n$-- a missing photo may be added; an existing photo cannot be changed
  if (to_jsonb(new)-stat_cols-'photo_url') is distinct from (to_jsonb(old)-stat_cols-'photo_url')
     or (new.photo_url is distinct from old.photo_url and nullif(trim(coalesce(old.photo_url, '')), '') is not null) then
    raise exception 'This squad is approved and locked. Contact the organiser.';
  end if;$n$);
  execute d;
end $$;
