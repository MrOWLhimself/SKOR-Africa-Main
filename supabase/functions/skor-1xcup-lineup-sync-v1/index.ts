import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.107.0";

// v5 (2026-11-01): loads all players (not just the first 1,000 rows); an unidentified player or a rejected row no longer aborts the whole match.
// v6 (2026-11-01): when the source page does not say who started (plain "home_lineup"/"guest_lineup" lists), starters are inferred from the
// match timeline on the same page: everyone not brought on as a substitute, provided that leaves 7-11 players. Otherwise the team is flagged
// (LINEUP_STARTERS_UNKNOWN). Substitution minutes are no longer cleared on re-runs when the source does not provide them.
// Requires the x-skor-cron-key header.
// Problems are recorded in competition_sync_issues (source = 1xCup) for operators to resolve.
const db = createClient(Deno.env.get('SUPABASE_URL') || '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '', { auth: { persistSession: false, autoRefreshToken: false } });
const SRC = '15de7a2e-d346-41eb-b849-c6d67c6d4b75', T = '1xcup-2026-tournament', W = 'https://1xcup.ng';
const ISSUE_CODES = ['UNRESOLVED_LINEUP_PLAYER', 'LINEUP_ROW_REJECTED', 'LINEUP_STARTERS_UNKNOWN'];
const J = (x: any, s = 200) => new Response(JSON.stringify(x), { status: s, headers: { 'content-type': 'application/json' } });
const nm = (v: any) => String(v ?? '').trim().replace(/^#?\d+\s+/, '').replace(/\s+/g, ' ').toLowerCase();

function arrs(raw: string) {
  const out: any[] = [];
  for (const m of raw.matchAll(/(?:\\?"|')([^"']*(?:lineup|line_up|starting|starter|substitute|bench)[^"']*)(?:\\?"|')\s*:/gi)) {
    const p = (m.index || 0) + m[0].length, s = raw.indexOf('[', p);
    if (s < 0 || s - p > 300) continue;
    let d = 0, q = false, e = false;
    for (let i = s; i < Math.min(raw.length, s + 120000); i++) {
      const c = raw[i];
      if (e) { e = false; continue }
      if (c === '\\') { e = true; continue }
      if (c === '"') q = !q;
      if (q) continue;
      if (c === '[') d++;
      if (c === ']' && --d === 0) {
        const z = raw.slice(s, i + 1);
        for (const v of [z, z.replace(/\\"/g, '"').replace(/\\\\/g, '\\')]) try { const a = JSON.parse(v); if (Array.isArray(a)) { out.push({ key: m[1], items: a }); break } } catch { }
        break;
      }
    }
  }
  return out;
}

// Match timeline embedded in the page (same parser as the event sync).
function timeline(raw: string): any[] {
  for (const k of ['\\"timeline\\":', '"timeline":']) {
    const p = raw.indexOf(k); if (p < 0) continue;
    const a = raw.indexOf('[', p); if (a < 0) continue;
    let d = 0, q = false, e = false;
    for (let i = a; i < raw.length; i++) {
      const c = raw[i];
      if (e) { e = false; continue }
      if (c === '\\') { e = true; continue }
      if (c === '"') q = !q;
      if (q) continue;
      if (c === '[') d++;
      if (c === ']' && --d === 0) { const x = raw.slice(a, i + 1); for (const y of [x, x.replace(/\\"/g, '"').replace(/\\\\/g, '\\')]) try { return JSON.parse(y) } catch { } break }
    }
  }
  return [];
}

function flat(x: any, key: string, a: any[] = []) {
  if (Array.isArray(x)) { x.forEach(y => flat(y, key, a)); return a }
  if (x && typeof x === 'object') {
    const n = x.player_name ?? x.display_name ?? x.name ?? x.full_name ?? x.player?.name, p = x.player_id ?? x.player?.id ?? x.id;
    if (n) a.push({ key, raw: x, name: n, pid: p }); else for (const v of Object.values(x)) if (v && typeof v === 'object') flat(v, key, a);
  }
  return a;
}

// The API returns at most 1,000 rows per request; this tournament has ~2,500 players and links.
// Reading only the first page left most players "unidentified", so read every page.
async function fetchAll(build: () => any) {
  const rows: any[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await build().range(from, from + 999);
    if (error) throw error;
    rows.push(...(data || []));
    if (!data || data.length < 1000) return { data: rows, error: null };
  }
}

async function run(ids: string[]) {
  const [pm, tp] = await Promise.all([
    fetchAll(() => db.from('competition_sync_entity_links').select('external_id,local_id').eq('source_id', SRC).eq('entity_type', 'PLAYER').order('external_id')),
    fetchAll(() => db.from('tournament_players').select('id,profile_id,team_id,display_name,photo_url,position,jersey_number').eq('tournament_id', T).order('id')),
  ]);
  const pmap = new Map((pm.data || []).map((x: any) => [String(x.external_id), x.local_id])), out = [];
  for (const ext of ids) {
    const issues: any[] = [];
    try {
      const ml = await db.from('competition_sync_entity_links').select('local_id').eq('source_id', SRC).eq('entity_type', 'MATCH').eq('external_id', ext).maybeSingle();
      if (!ml.data?.local_id) continue;
      const mq = await db.from('matches').select('home_team_id,away_team_id').eq('id', ml.data.local_id).single();
      const r = await fetch(`${W}/matches/${ext}`, { headers: { 'User-Agent': 'SKOR-Africa-1xCup-LineupSync/1.2' } });
      if (!r.ok) throw Error(`source_${r.status}`);
      const html = await r.text();
      const aa = arrs(html);
      // Players brought ON in the timeline (incoming player is the event's main player).
      const subsOn = timeline(html).filter((x: any) => /sub/i.test(String(x.event_type || '')));
      const cameOn = (pid: any, name: any) => subsOn.some((x: any) => (pid != null && x.player_id != null && String(x.player_id) === String(pid)) || (nm(x.player_name) && nm(x.player_name) === nm(name)));
      let n = 0, skipped = 0, rejected = 0, inferred = 0;
      const rows: any[] = [];
      for (const A of aa) {
        const side = /home/i.test(A.key) ? 'home' : /guest|away/i.test(A.key) ? 'away' : null;
        for (const x of flat(A.items, A.key)) {
          const z = x.raw || {}, profile = pmap.get(String(x.pid ?? '')) || null;
          let team = side === 'home' ? mq.data.home_team_id : side === 'away' ? mq.data.away_team_id : null;
          let tpRow = (tp.data || []).find((p: any) => profile && p.profile_id === profile && (!team || p.team_id === team));
          if (!team && tpRow) team = tpRow.team_id;
          if (!team) continue;
          if (!tpRow) { const c = (tp.data || []).filter((p: any) => p.team_id === team && nm(p.display_name) === nm(x.name)); if (c.length === 1) tpRow = c[0] }
          const displayName = String(x.name).replace(/\s*\(c\)\s*/ig, ' ').trim();
          if (!tpRow) {
            // Cannot be linked to a SKOR player: skip this row instead of failing the whole lineup.
            skipped++;
            issues.push({ code: 'UNRESOLVED_LINEUP_PLAYER', message: `Lineup player "${displayName}" could not be matched to a registered SKOR player`, payload: { match_id: ml.data.local_id, team_id: team, player_name: displayName, external_player_id: x.pid ?? null, source_key: A.key } });
            continue;
          }
          const explicitStart = z.is_starting ?? z.is_starter ?? z.starting ?? z.starter, explicitSub = z.is_substitute ?? z.substitute ?? z.is_sub ?? z.bench;
          const start = explicitStart == null ? /starting|starter/i.test(A.key) && !/sub|bench/i.test(A.key) : Boolean(explicitStart);
          const sub = explicitSub == null ? /substitute|bench/i.test(A.key) : Boolean(explicitSub);
          const jersey = z.jersey_number ?? z.shirt_number ?? z.number ?? z.jersey;
          const id = `1xcup-lineup:${ext}:${team}:${tpRow.id}`;
          const subIn = Number(z.subbed_in_minute ?? z.subbed_on_minute) || null, subOut = Number(z.subbed_out_minute ?? z.subbed_off_minute) || null;
          rows.push({ known: explicitStart != null || explicitSub != null || /starting|starter|substitute|bench/i.test(A.key), cameOn: cameOn(x.pid, x.name), row: { id, lineup_id: `1xcup-lineup:${ext}:${team}`, match_id: ml.data.local_id, team_id: team, player_id: tpRow.id, tournament_player_id: tpRow.id, display_name: displayName, photo_url: tpRow.photo_url || z.photo_url || z.image || null, position: z.position || tpRow.position || null, jersey_number: Number(jersey) || tpRow.jersey_number || null, is_starting: start, is_substitute: sub, is_captain: Boolean(z.is_captain ?? z.captain ?? /\(c\)/i.test(String(x.name))), is_vice_captain: Boolean(z.is_vice_captain ?? false), is_goalkeeper: Boolean(z.is_goalkeeper ?? z.goalkeeper ?? String(z.position ?? tpRow.position ?? '').toLowerCase().includes('goalkeeper')), order_index: Number(z.order_index ?? z.order) || null, bench_order: Number(z.bench_order) || null,
            // Only send substitution minutes the source actually gives, so minutes applied by recorded substitutions are kept.
            ...(subIn ? { subbed_in_minute: subIn } : {}), ...(subOut ? { subbed_out_minute: subOut } : {}),
            description: 'Official 1xCup source lineup', updated_at: new Date().toISOString() } });
        }
      }
      // Infer starters per team when the source gives no starter/bench information at all.
      for (const team of new Set(rows.map(x => x.row.team_id))) {
        const t = rows.filter(x => x.row.team_id === team);
        if (t.some(x => x.known || x.row.is_starting)) continue;
        const starters = t.filter(x => !x.cameOn);
        if (starters.length >= 7 && starters.length <= 11) {
          for (const x of t) { x.row.is_starting = !x.cameOn; x.row.is_substitute = x.cameOn; x.row.description = 'Official 1xCup source lineup (starters inferred from match timeline)'; }
          inferred += starters.length;
        } else {
          issues.push({ code: 'LINEUP_STARTERS_UNKNOWN', message: `Source lineup does not say who started, and ${starters.length} players were not brought on as substitutes, so starters could not be inferred`, payload: { match_id: ml.data.local_id, team_id: team, listed: t.length, not_subbed_on: starters.length } });
        }
      }
      for (const { row } of rows) {
        const q = await db.from('match_lineup_players').upsert(row, { onConflict: 'id' });
        if (q.error) {
          rejected++;
          issues.push({ code: 'LINEUP_ROW_REJECTED', message: `Lineup row for "${row.display_name}" was rejected: ${q.error.message}`, payload: { match_id: ml.data.local_id, team_id: row.team_id, tournament_player_id: row.tournament_player_id, player_name: row.display_name, error: q.error.message } });
          continue;
        }
        n++;
      }
      await recordIssues(ext, issues);
      out.push({ external_id: ext, ok: true, arrays: aa.map((x: any) => x.key), inserted: n, skipped_unresolved: skipped, rejected, starters_inferred: inferred });
    } catch (e) {
      out.push({ external_id: ext, ok: false, error: String((e as any)?.message || e) });
    }
  }
  return out;
}

// Replace this match's open lineup issues with the current run's findings.
async function recordIssues(ext: string, issues: any[]) {
  await db.from('competition_sync_issues').delete().eq('source_id', SRC).eq('external_id', ext).eq('status', 'OPEN').in('issue_code', ISSUE_CODES);
  if (!issues.length) return;
  await db.from('competition_sync_issues').insert(issues.map(i => ({ source_id: SRC, severity: 'WARNING', issue_code: i.code, entity_type: 'MATCH', external_id: ext, message: i.message.slice(0, 1000), payload: i.payload, status: 'OPEN' })));
}

Deno.serve(async req => {
  try {
    if (req.method !== 'POST') return J({ error: 'POST required' }, 405);
    // v6: scheduler credential required (same as the event sync); this function writes lineups.
    const v = await db.rpc('competition_sync_validate_cron_key', { p_key: req.headers.get('x-skor-cron-key') || '' });
    if (!v.data) return J({ error: 'invalid scheduler credential' }, 403);
    const b = await req.json().catch(() => ({}));
    let ids = Array.isArray(b.match_ids) ? b.match_ids.map(String) : [];
    if (!ids.length) {
      const q = await db.from('competition_sync_entity_links').select('external_id').eq('source_id', SRC).eq('entity_type', 'MATCH');
      ids = (q.data || []).map((x: any) => String(x.external_id)).sort((a: string, b: string) => Number(b) - Number(a)).slice(0, 20);
    }
    return J({ success: true, data: await run(ids) });
  } catch (e) {
    return J({ success: false, error: String((e as any)?.message || e) }, 500);
  }
});
