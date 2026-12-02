// Referee's Match Report (filled), modelled on the standard international report layout:
// score + half-time, fixture strip, line-ups with numbers / GK / captain, substitutes, bench officials,
// goals with assists, substitutions, cautions with reasons, expulsions, match officials, referee's remarks.
import { formatMinute, halfTimeScore, shortCode } from '@/lib/refereeReportRules';

const GREEN = [35, 120, 75];
const GOALS = ['goal', 'penalty_goal', 'own_goal'];
const YELLOWS = ['yellow_card'];
const REDS = ['red_card', 'second_yellow_red', 'second_yellow'];
const s = (v, f = '—') => (v === null || v === undefined || v === '' ? f : String(v));

export function buildRefereeMatchReport(jsPDF, payload) {
  const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true });
  const W = 210, M = 14, BOTTOM = 280;
  const m = payload.match || {}, t = payload.tournament || {}, rep = payload.refereeReport || {};
  const half = Number(m.period_duration_minutes) || Number(t.period_duration_minutes) || 45;
  const homeCode = shortCode(m.home_team_name), awayCode = shortCode(m.away_team_name);
  const teamCode = (id) => (id === m.home_team_id ? homeCode : id === m.away_team_id ? awayCode : '');
  const lineupTeams = payload.lineup?.teams || [];
  const roster = new Map();
  for (const side of lineupTeams) for (const p of side.players || []) {
    for (const k of [p.tournament_player_id, p.player_id, p.id]) if (k) roster.set(String(k), p);
  }
  const shirt = (id, name) => {
    const p = id ? roster.get(String(id)) : null;
    const n = p?.jersey_number ?? null;
    const nm = name || p?.display_name || p?.player_name || '';
    return n != null && n !== '' ? `${n} ${nm}` : nm || '—';
  };
  const events = (payload.events || []).filter((e) => !['rejected', 'deleted', 'voided', 'cancelled'].includes(String(e.status || '').toLowerCase()))
    .sort((a, b) => (Number(a.minute) || 0) - (Number(b.minute) || 0) || (Number(a.event_second) || 0) - (Number(b.event_second) || 0));
  const minuteOf = (e) => formatMinute(e.minute, e.period, half);
  let y = 0;
  let page = 1;

  const footer = () => {
    doc.setFont('helvetica', 'normal'); doc.setFontSize(7); doc.setTextColor(130);
    doc.text('SKOR Africa · referee\'s match report', M, 290);
    doc.text(`page ${page}`, W - M, 290, { align: 'right' });
  };
  const newPage = () => { footer(); doc.addPage(); page += 1; y = 18; };
  const ensure = (h) => { if (y + h > BOTTOM) newPage(); };
  const heading = (label) => {
    ensure(30); y += 7;
    doc.setFont('helvetica', 'bold'); doc.setFontSize(11); doc.setTextColor(...GREEN); doc.text(label, M, y); y += 5;
  };
  // Simple ruled table with a tinted header row.
  const table = (cols, rows, widths, { x = M, empty = 'None', header = true } = {}) => {
    const w = widths.reduce((a, b) => a + b, 0);
    ensure(14);
    let cx = x;
    if (header) {
      doc.setFillColor(236, 244, 238); doc.rect(x, y, w, 6.5, 'F');
      doc.setFont('helvetica', 'bold'); doc.setFontSize(8.2); doc.setTextColor(...GREEN);
      cols.forEach((c, i) => { doc.text(c, cx + 1.5, y + 4.5); cx += widths[i]; });
      y += 6.5;
    }
    doc.setDrawColor(20); doc.setLineWidth(0.6); doc.line(x, y, x + w, y); doc.setLineWidth(0.2);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8.6); doc.setTextColor(25);
    if (!rows.length) { y += 5; doc.setFont('helvetica', 'italic'); doc.setTextColor(110); doc.text(empty, x + 1.5, y); y += 3; doc.setFont('helvetica', 'normal'); doc.setTextColor(25); return; }
    for (const r of rows) {
      const lines = r.map((v, i) => doc.splitTextToSize(s(v, ''), widths[i] - 3));
      const h = Math.max(6, Math.max(...lines.map((l) => l.length)) * 3.8 + 2.2);
      ensure(h);
      cx = x; lines.forEach((l, i) => { doc.text(l, cx + 1.5, y + 4.2); cx += widths[i]; });
      y += h; doc.setDrawColor(200); doc.line(x, y, x + w, y);
    }
  };

  // ── Title block
  y = 16;
  doc.setFont('helvetica', 'bold'); doc.setFontSize(10); doc.setTextColor(...GREEN); doc.text("REFEREE'S MATCH REPORT", M, y); y += 5;
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(110);
  doc.text([s(t.name, 'Competition'), s(m.round_name || m.stage, '')].filter((x) => x && x !== '—').join(' · '), M, y); y += 12;
  doc.setFont('helvetica', 'bold'); doc.setFontSize(14); doc.setTextColor(15);
  doc.text(doc.splitTextToSize(s(m.home_team_name, 'Home'), 70), 92, y, { align: 'right' });
  doc.text(doc.splitTextToSize(s(m.away_team_name, 'Away'), 70), 118, y);
  doc.setFontSize(22); doc.text(`${m.home_score ?? 0} – ${m.away_score ?? 0}`, 105, y + 2, { align: 'center' });
  const ht = halfTimeScore(events, m, half);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(110);
  doc.text(`Half-time ${ht.home} – ${ht.away}`, 105, y + 9, { align: 'center' }); y += 18;

  // ── Fixture strip
  const started = m.actual_kickoff_at ? new Date(m.actual_kickoff_at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Lagos' }) : null;
  const date = m.match_date ? new Date(`${m.match_date}T12:00:00`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) : '—';
  table(['Round', 'Date', 'Kick-off', 'Venue'], [[s(m.round_name || m.group_name || m.stage), date, `${s(m.match_time ? String(m.match_time).slice(0, 5) : null, 'TBC')} (WAT)${started ? `; started ${started}` : ''}`, s(m.venue)]], [45, 50, 45, 42]);

  // ── Line-ups (two columns)
  heading('Line-ups');
  const colW = 88, gap = 6;
  const officialsFor = (teamId) => (payload.teamOfficials || []).filter((o) => o.team_id === teamId && String(o.status || 'active').toLowerCase() !== 'inactive');
  const sides = [[m.home_team_id, m.home_team_name, homeCode], [m.away_team_id, m.away_team_name, awayCode]];
  const startY = y; let maxY = y;
  sides.forEach(([teamId, name, code], idx) => {
    const x = M + idx * (colW + gap);
    const side = lineupTeams.find((sd) => sd.team_id === teamId) || { players: [] };
    const players = [...(side.players || [])].sort((a, b) => (Number(a.jersey_number) || 99) - (Number(b.jersey_number) || 99));
    y = startY;
    doc.setFont('helvetica', 'bold'); doc.setFontSize(9.5); doc.setTextColor(20);
    doc.text(doc.splitTextToSize(`${code} · ${s(name)}`, colW), x, y); y += 4;
    const starters = players.filter((p) => p.is_starting).map((p) => [s(p.jersey_number, ''), `${p.display_name || p.player_name || ''}${p.is_goalkeeper ? ' (GK)' : ''}${p.is_captain ? ' (C)' : ''}`]);
    const subs = players.filter((p) => !p.is_starting).map((p) => [s(p.jersey_number, ''), p.display_name || p.player_name || '']);
    table(['No.', 'Starting'], starters, [14, colW - 14], { x, empty: 'No approved line-up' });
    table(['No.', 'Substitutes'], subs, [14, colW - 14], { x, empty: 'None listed' });
    const bench = officialsFor(teamId);
    if (bench.length) {
      y += 3; doc.setFont('helvetica', 'bold'); doc.setFontSize(8); doc.setTextColor(20);
      const txt = doc.splitTextToSize(`Bench officials: ${bench.map((o) => `${o.full_name} (${o.role || 'Other'})`).join(', ')}`, colW);
      doc.setFont('helvetica', 'normal'); doc.text(txt, x, y + 1); y += txt.length * 3.6 + 2;
    }
    maxY = Math.max(maxY, y);
  });
  y = maxY;

  // ── Goals
  heading('Goals');
  table(['Minute', 'Team', 'Scorer', 'Type'], events.filter((e) => GOALS.includes(String(e.event_type).toLowerCase())).map((e) => {
    const type = String(e.event_type).toLowerCase();
    const assistName = e.related_player_name || e.metadata?.assist_player_name;
    const assistId = e.related_player_id || e.metadata?.assist_player_id;
    return [minuteOf(e), teamCode(e.team_id), `${shirt(e.player_id, e.player_name)}${assistName && type !== 'own_goal' ? ` (assist: ${shirt(assistId, assistName)})` : ''}`, type === 'penalty_goal' ? 'Penalty' : type === 'own_goal' ? 'Own goal' : ''];
  }), [20, 24, 112, 26]);

  // ── Substitutions (SKOR records player_name = on, related_player_name = off)
  heading('Substitutions');
  table(['Minute', 'Team', 'Off', 'On'], events.filter((e) => String(e.event_type).toLowerCase() === 'substitution').map((e) => [
    minuteOf(e), teamCode(e.team_id),
    shirt(e.metadata?.player_off_id || e.related_player_id, e.related_player_name),
    shirt(e.metadata?.player_on_id || e.player_id, e.player_name),
  ]), [20, 24, 69, 69]);

  // ── Cautions / expulsions
  const reason = (e) => e.metadata?.reason || e.metadata?.card_reason || e.metadata?.offence || e.event_outcome || '';
  heading('Cautions (yellow cards)');
  table(['Minute', 'Team', 'Player', 'Reason'], events.filter((e) => YELLOWS.includes(String(e.event_type).toLowerCase())).map((e) => [minuteOf(e), teamCode(e.team_id), shirt(e.player_id, e.player_name), reason(e)]), [20, 24, 80, 58]);
  heading('Expulsions (red cards)');
  table(['Minute', 'Team', 'Player', 'Reason'], events.filter((e) => REDS.includes(String(e.event_type).toLowerCase())).map((e) => [minuteOf(e), teamCode(e.team_id), shirt(e.player_id, e.player_name), reason(e) || (String(e.event_type).toLowerCase() !== 'red_card' ? 'Second caution' : '')]), [20, 24, 80, 58]);

  // ── Match officials
  heading('Match officials');
  const ROLE = { REFEREE: 'Referee', ASSISTANT_REFEREE_1: 'Assistant referee 1', ASSISTANT_REFEREE_2: 'Assistant referee 2', FOURTH_OFFICIAL: 'Fourth official', MATCH_COMMISSIONER: 'Match commissioner' };
  const officials = (payload.matchOfficials || payload.assignments || []).filter((a) => !['revoked', 'declined', 'replaced'].includes(String(a.status || '').toLowerCase()));
  table(['Role', 'Official'], officials.map((a) => [ROLE[String(a.role || '').toUpperCase()] || s(a.role).replace(/_/g, ' ').toLowerCase().replace(/^./, (c) => c.toUpperCase()), s(a.official_display_name || a.full_name || a.user_email)]), [60, 122], { empty: 'Not assigned' });

  // ── Remarks
  heading("Referee's remarks");
  const delay = Number(rep.kickoff_delay_minutes);
  table(['', ''], [
    ['Ground', s(rep.pitch_condition)], ['Weather', s(rep.weather)],
    ['Kick-off', Number.isFinite(delay) ? (delay > 0 ? `${delay} minutes late` : 'On time') : (started ? `Started ${started}` : '—')],
    ['Attendance', s(rep.attendance)],
    ['Incidents', s(rep.incidents || rep.match_interruptions || rep.protest_incident_notes, 'None')],
    ['Comments', s(rep.referee_comments || rep.additional_notes)],
  ], [60, 122], { header: false });

  // ── Status box
  ensure(16); y += 6;
  const confirmed = ['accepted', 'verified', 'approved'].includes(String(rep.status || '').toLowerCase()) || ['VERIFIED', 'PUBLISHED'].includes(String(payload.verification?.verification_status || ''));
  doc.setDrawColor(...GREEN); doc.setLineWidth(0.5); doc.rect(M, y, W - 2 * M, 8); doc.setLineWidth(0.2);
  doc.setFont('helvetica', 'italic'); doc.setFontSize(9); doc.setTextColor(confirmed ? 30 : 110);
  doc.text(confirmed ? 'Confirmed by the referee.' : 'Not yet confirmed by the referee (provisional).', M + 2, y + 5.3);
  footer();
  return doc;
}
