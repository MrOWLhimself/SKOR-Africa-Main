-- V74.6.19 Season-first organizer architecture.
-- No new stage or participation tables. competition_stages is canonical for a season.

CREATE UNIQUE INDEX IF NOT EXISTS competition_stages_one_order_per_season_idx
ON public.competition_stages(season_id, order_index)
WHERE season_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS competition_stages_season_current_idx
ON public.competition_stages(season_id, is_current, status);

CREATE OR REPLACE FUNCTION public.project_competition_stage_to_tournament_stage()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=public
AS $$
DECLARE v_tid text; v_id text;
BEGIN
  v_tid := NEW.tournament_id;
  IF v_tid IS NULL AND NEW.season_id IS NOT NULL THEN
    SELECT tournament_id INTO v_tid FROM public.seasons WHERE id=NEW.season_id;
  END IF;
  IF v_tid IS NULL THEN RETURN NEW; END IF;

  v_id := 'stage-projection-' || NEW.id;
  INSERT INTO public.tournament_stages
    (id,tournament_id,competition_id,season_id,stage_name,stage_order,stage_type,format,status,teams_advance,created_at,updated_at)
  VALUES
    (v_id,v_tid,NEW.competition_id,NEW.season_id,NEW.name,NEW.order_index,NEW.stage_type,NEW.format,NEW.status,NEW.qualifiers_per_group,now(),now())
  ON CONFLICT (id) DO UPDATE SET
    tournament_id=excluded.tournament_id,
    competition_id=excluded.competition_id,
    season_id=excluded.season_id,
    stage_name=excluded.stage_name,
    stage_order=excluded.stage_order,
    stage_type=excluded.stage_type,
    format=excluded.format,
    status=excluded.status,
    teams_advance=excluded.teams_advance,
    updated_at=now();
  IF NEW.tournament_id IS NULL THEN
    UPDATE public.competition_stages SET tournament_id=v_tid WHERE id=NEW.id;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_project_competition_stage_to_tournament_stage ON public.competition_stages;
CREATE TRIGGER trg_project_competition_stage_to_tournament_stage
AFTER INSERT OR UPDATE OF tournament_id,season_id,competition_id,name,order_index,stage_type,format,status,qualifiers_per_group
ON public.competition_stages
FOR EACH ROW EXECUTE FUNCTION public.project_competition_stage_to_tournament_stage();

CREATE OR REPLACE VIEW public.canonical_season_stages AS
SELECT cs.id,cs.competition_id,cs.season_id,coalesce(cs.tournament_id,s.tournament_id) tournament_id,
       cs.name,cs.slug,cs.stage_type,cs.format,cs.order_index,cs.status,cs.is_active,cs.is_current,
       cs.groups_count,cs.teams_per_group,cs.qualifiers_per_group,cs.home_away,cs.fixtures_generated,
       cs.start_date,cs.end_date,cs.carry_points_mode,cs.carry_points_rules
FROM public.competition_stages cs
JOIN public.seasons s ON s.id=cs.season_id;
