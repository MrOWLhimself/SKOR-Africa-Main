import { supabase } from '@/lib/supabase';

const TABLE_STAGES = ['league', 'group', 'qualifying', 'area'];

/** Pure: pick the rows the public Standings tab shows and label each with its group. */
export function shareTableRows({ standings = [], stages = [], groups = [], groupTeams = [], teams = [] }) {
  const tableStages = stages.filter((s) => TABLE_STAGES.includes(String(s.stage_type || '').toLowerCase()));
  const scoped = standings.filter((s) => s.stage_id);
  const legacy = standings.filter((s) => !s.stage_id);
  const current = tableStages.find((s) => s.is_current) || tableStages.find((s) => s.is_active)
    || tableStages.find((s) => scoped.some((r) => r.stage_id === s.id));
  const rows = current ? scoped.filter((s) => s.stage_id === current.id) : (scoped.length ? scoped : legacy);
  const groupOf = new Map();
  for (const g of groups) for (const gt of groupTeams) if (gt.group_id === g.id) groupOf.set(gt.team_id, g.group_name || g.name || '');
  const logo = new Map(teams.map((t) => [t.id, t.logo_url]));
  const n = (v) => Number(v || 0);
  return rows.map((st) => ({
    team_id: st.team_id, team: st.team_name, group: st.group_name || groupOf.get(st.team_id) || '',
    played: n(st.played), won: n(st.won), drawn: n(st.drawn), lost: n(st.lost), gf: n(st.goals_for), ga: n(st.goals_against),
    gd: n(st.goal_difference), points: n(st.points), rank: st.rank_position ?? null, logo: logo.get(st.team_id) || null,
  })).sort((a, b) => a.group.localeCompare(b.group, undefined, { numeric: true }) || (a.rank ?? 999) - (b.rank ?? 999) || b.points - a.points || b.gd - a.gd || b.gf - a.gf);
}

export async function loadShareTable(tournamentId) {
  const [st, sg, gr, gt] = await Promise.all([
    supabase.from('standings').select('team_id,team_name,group_name,stage_id,played,won,drawn,lost,goals_for,goals_against,goal_difference,points,rank_position').eq('tournament_id', tournamentId).limit(500),
    supabase.from('competition_stages').select('id,stage_type,is_current,is_active,order_index').eq('tournament_id', tournamentId),
    supabase.from('tournament_groups').select('id,group_name').eq('tournament_id', tournamentId).limit(50),
    supabase.from('group_teams').select('group_id,team_id').eq('tournament_id', tournamentId).limit(500),
  ]);
  if (st.error) throw st.error;
  const ids = [...new Set((st.data || []).map((r) => r.team_id).filter(Boolean))];
  const tm = ids.length ? await supabase.from('teams').select('id,logo_url').in('id', ids) : { data: [] };
  return shareTableRows({ standings: st.data || [], stages: sg.data || [], groups: gr.data || [], groupTeams: gt.data || [], teams: tm.data || [] });
}
