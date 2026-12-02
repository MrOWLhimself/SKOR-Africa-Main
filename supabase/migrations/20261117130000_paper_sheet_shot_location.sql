-- Paper Match Analysis Sheets record shirt number and minute only, not where on the pitch a shot was taken.
-- Shots typed from a paper sheet (metadata.paper_sheet = true) no longer require pitch coordinates;
-- live analyst-console shots still do.
do $d$ declare def text; begin
  def := pg_get_functiondef('private.phase12_apply_spatial_fields()'::regprocedure);
  if position('paper_sheet' in def) > 0 then return; end if;
  if position($x$if d.location_mode='REQUIRED' and sx is null then$x$ in def) = 0 then raise exception 'pattern not found'; end if;
  def := replace(def, $x$if d.location_mode='REQUIRED' and sx is null then$x$,
    $y$if d.location_mode='REQUIRED' and sx is null and coalesce(new.metadata->>'paper_sheet','') <> 'true' then$y$);
  execute def;
end $d$;
