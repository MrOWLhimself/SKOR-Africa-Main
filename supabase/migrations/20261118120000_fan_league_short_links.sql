-- Short Fan League links. A league can be renamed (e.g. /fan-league/ihfl6) while every old link and printed QR code keeps working:
-- old slugs are kept in previous_slugs and still resolve; the app then moves the visitor to the current link.
alter table public.fan_leagues add column if not exists previous_slugs text[] not null default '{}';
create index if not exists fan_leagues_previous_slugs on public.fan_leagues using gin (previous_slugs);

do $d$ declare def text; begin
  def := pg_get_functiondef('public.skor_fl_get(text)'::regprocedure);
  if position('previous_slugs' in def) = 0 then
    if position('where slug = p_ref or id::text = p_ref' in def) = 0 then raise exception 'skor_fl_get lookup not found'; end if;
    def := replace(def, 'where slug = p_ref or id::text = p_ref', 'where slug = p_ref or p_ref = any(previous_slugs) or id::text = p_ref');
    execute def;
  end if;
  def := pg_get_functiondef('public.skor_fl_save(text, jsonb)'::regprocedure);
  if position('previous_slugs' in def) = 0 then
    if position('where slug = s)' in def) = 0 then raise exception 'skor_fl_save slug loop not found'; end if;
    def := replace(def, 'where slug = s)', 'where slug = s or s = any(previous_slugs))');
    execute def;
  end if;
end $d$;

-- Inter Hostel Football League 6.0 Fan League: /fan-league/ihfl6
update public.fan_leagues
set previous_slugs = array(select distinct x from unnest(previous_slugs || slug) x where x <> 'ihfl6'), slug = 'ihfl6', updated_at = now()
where id = '36fada9a-ff7e-4322-963c-fbaeba3ba33a' and slug <> 'ihfl6';
