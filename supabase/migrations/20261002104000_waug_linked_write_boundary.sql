-- Linked WAUG records remain inside the verified Games workflow.
-- Other competitions retain their existing write policies and triggers.
create function private.waug_linked_write_guard() returns trigger
language plpgsql security definer set search_path='' as $$
declare j jsonb; previous jsonb; protected boolean:=false; begin
 j:=case when tg_op='DELETE' then to_jsonb(old) else to_jsonb(new) end;
 previous:=case when tg_op='UPDATE' then to_jsonb(old) else j end;
 if tg_table_name='sport_rule_profiles' then
  protected:=j->>'profile_type'='waug_programme' or previous->>'profile_type'='waug_programme';
 elsif tg_table_name='sport_engine_bindings' then
  protected:=private.is_waug_game(nullif(j->>'game_id','')::uuid) or private.is_waug_game(nullif(previous->>'game_id','')::uuid);
 else
  protected:=exists(select 1 from public.sport_engine_bindings b where private.is_waug_game(b.game_id) and (
   (tg_table_name='competitions' and b.competition_id in (j->>'id',previous->>'id')) or
   (tg_table_name='tournaments' and b.tournament_id in (j->>'id',previous->>'id')) or
   b.competition_id in (j->>'competition_id',previous->>'competition_id') or
   b.tournament_id in (j->>'tournament_id',previous->>'tournament_id') or
   (tg_table_name='matches' and exists(select 1 from public.seasons s where s.id in (j->>'season_id',previous->>'season_id') and s.competition_id=b.competition_id))));
 end if;
 if protected and coalesce(current_setting('skor.waug_operation',true),'')<>'enabled' then raise exception 'Manage WAUG records through Games operations' using errcode='42501'; end if;
 if tg_op='DELETE' then return old; else return new; end if;
end $$;
revoke all on function private.waug_linked_write_guard() from public,anon,authenticated;
do $$ declare t text; begin
 foreach t in array array['competitions','seasons','tournaments','matches','sport_rule_profiles','sport_engine_bindings'] loop
  execute format('create trigger zz_waug_linked_write_guard before insert or update or delete on public.%I for each row execute function private.waug_linked_write_guard()',t);
 end loop;
end $$;
