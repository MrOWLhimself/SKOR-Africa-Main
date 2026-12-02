import { loadJsPDF } from './pdfAssets';
// SKOR Match Desk: downloadable match report (score, possession, team stats, official event timeline).
import { saveBlob, fileSlug } from '@/lib/fileDownload';

const LABEL = {
  goal: 'Goal', penalty_goal: 'Penalty goal', own_goal: 'Own goal', penalty_miss: 'Penalty missed', yellow_card: 'Yellow card',
  red_card: 'Red card', second_yellow_red: 'Second yellow (red)', substitution: 'Substitution', shot_on_target: 'Shot on target',
  shot_off_target: 'Shot off target', shot_blocked: 'Shot blocked', big_chance_created: 'Big chance', corner: 'Corner',
  offside: 'Offside', foul: 'Foul', goalkeeper_save: 'Goalkeeper save',
};
const KEY_EVENTS = new Set(['goal', 'penalty_goal', 'own_goal', 'penalty_miss', 'yellow_card', 'red_card', 'second_yellow_red', 'substitution']);

export async function downloadMatchDeskReport({ match, stats, possession, halfMinutes }) {
  const { jsPDF } = await loadJsPDF();
  const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true });
  const W = 210, M = 14;
  const home = match.home_team_name || 'Home', away = match.away_team_name || 'Away';
  const teamName = (id) => (id === match.home_team_id ? home : id === match.away_team_id ? away : '');
  let y = 0;
  const header = () => {
    doc.setFillColor(13, 17, 23); doc.rect(0, 0, W, 24, 'F');
    doc.setFillColor(191, 254, 0); doc.rect(0, 24, W, 1.2, 'F');
    doc.setFont('helvetica', 'bold'); doc.setFontSize(15); doc.setTextColor(191, 254, 0); doc.text('SKOR AFRICA', M, 15);
    doc.setFontSize(8); doc.setTextColor(255); doc.text('MATCH REPORT', W - M, 11, { align: 'right' });
    doc.setFont('helvetica', 'normal'); doc.text('skor.africa', W - M, 17, { align: 'right' });
    y = 34;
  };
  const ensure = (h) => { if (y + h > 280) { doc.addPage(); header(); } };
  header();

  // Score block
  doc.setTextColor(20); doc.setFont('helvetica', 'bold'); doc.setFontSize(18);
  doc.text(`${home}  ${match.home_score ?? 0} - ${match.away_score ?? 0}  ${away}`, W / 2, y, { align: 'center', maxWidth: W - 2 * M }); y += 7;
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(90);
  doc.text([match.match_date, match.match_time, match.venue, `${halfMinutes} min halves`, match.status].filter(Boolean).join('  ·  '), W / 2, y, { align: 'center' }); y += 10;

  // Possession bar
  doc.setTextColor(20); doc.setFont('helvetica', 'bold'); doc.setFontSize(10); doc.text('Possession', M, y);
  doc.text(`${possession.home}%  -  ${possession.away}%`, W - M, y, { align: 'right' }); y += 3;
  const barW = W - 2 * M;
  doc.setFillColor(191, 254, 0); doc.rect(M, y, (barW * possession.home) / 100, 4, 'F');
  doc.setFillColor(56, 189, 248); doc.rect(M + (barW * possession.home) / 100, y, (barW * possession.away) / 100, 4, 'F'); y += 11;

  // Stats table
  doc.setFontSize(9); doc.setFont('helvetica', 'bold'); doc.setFillColor(238, 244, 229); doc.rect(M, y - 4.5, barW, 7, 'F');
  doc.text(home, M + 2, y); doc.text('Team stats', W / 2, y, { align: 'center' }); doc.text(away, W - M - 2, y, { align: 'right' }); y += 7;
  doc.setFont('helvetica', 'normal');
  for (const r of stats.rows) {
    ensure(7);
    doc.text(`${r.home}${r.suffix || ''}`, M + 2, y); doc.text(r.label, W / 2, y, { align: 'center' }); doc.text(`${r.away}${r.suffix || ''}`, W - M - 2, y, { align: 'right' });
    doc.setDrawColor(225); doc.line(M, y + 2, W - M, y + 2); y += 6.5;
  }
  y += 6;

  // Key events timeline
  const events = (stats.official || []).filter((e) => KEY_EVENTS.has(String(e.event_type).toLowerCase()));
  ensure(14); doc.setFont('helvetica', 'bold'); doc.setFontSize(11); doc.text('Key events', M, y); y += 7;
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9);
  if (!events.length) { doc.text('No goals, cards or substitutions recorded.', M, y); y += 6; }
  for (const e of events) {
    ensure(7);
    const who = e.event_type === 'substitution' ? `${e.player_name || '?'} on, ${e.related_player_name || '?'} off` : (e.player_name || '');
    doc.text(`${e.minute ?? 0}'`, M + 2, y);
    doc.text(`${LABEL[e.event_type] || e.event_type}${who ? ` - ${who}` : ''}`, M + 14, y, { maxWidth: 125 });
    doc.text(teamName(e.team_id), W - M - 2, y, { align: 'right' });
    y += 6;
  }

  const total = doc.getNumberOfPages();
  for (let i = 1; i <= total; i++) {
    doc.setPage(i); doc.setFontSize(7); doc.setTextColor(120);
    doc.text(`Captured on SKOR Match Desk · ${stats.analysisCount} analysis events · Generated ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC`, M, 290);
    doc.text(`${i}/${total}`, W - M, 290, { align: 'right' });
  }
  saveBlob(doc.output('blob'), `${fileSlug(home)}-vs-${fileSlug(away)}-match-report.pdf`);
}
