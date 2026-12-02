import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { isLiveMatch, matchDayKey } from '@/lib/organizerWorkspace';
import TeamCrest from '@/components/team/TeamCrest';

const PLAYED = /completed|ended|finished|full|ft|closed/i;
const roundNo = (m) => Number(m.round_number ?? m.round ?? 9999) || 9999;

/** Chronological order: dated matches by day and kickoff time, then matches still waiting for a date by round. */
export function sortMatchesByDate(matches = []) {
  return matches.slice().sort((a, b) => {
    const da = matchDayKey(a), db = matchDayKey(b);
    if (da && !db) return -1;
    if (!da && db) return 1;
    return (da || '').localeCompare(db || '')
      || String(a.match_time || '99:99').localeCompare(String(b.match_time || '99:99'))
      || roundNo(a) - roundNo(b)
      || String(a.group_name || '').localeCompare(String(b.group_name || ''))
      || String(a.home_team_name || '').localeCompare(String(b.home_team_name || ''));
  });
}

function dayLabel(key) {
  const d = new Date(`${key}T12:00:00`);
  if (Number.isNaN(d.getTime())) return key;
  return d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
}

export default function WorkspaceMatchList({ matches = [], empty = 'No matches to show.' }) {
  if (!matches.length) return <p className="rounded-xl border border-dashed border-border p-5 text-sm text-muted-foreground">{empty}</p>;
  const groups = [];
  for (const m of sortMatchesByDate(matches)) {
    const day = matchDayKey(m);
    const key = day || `pending-${roundNo(m)}`;
    const label = day ? dayLabel(day) : `Date not set${roundNo(m) < 9999 ? ` · Round ${roundNo(m)}` : ''}`;
    if (!groups.length || groups[groups.length - 1].key !== key) groups.push({ key, label, items: [] });
    groups[groups.length - 1].items.push(m);
  }
  return <div className="space-y-5">{groups.map((g) => <section key={g.key}>
    <h3 className="mb-2 flex items-center justify-between text-xs font-black uppercase tracking-wider text-muted-foreground"><span>{g.label}</span><span>{g.items.length} {g.items.length === 1 ? 'match' : 'matches'}</span></h3>
    <div className="space-y-2">{g.items.map((match) => {
      const showScore = match.home_score != null && match.away_score != null && (PLAYED.test(match.status || '') || isLiveMatch(match));
      const meta = [match.match_time ? match.match_time.slice(0, 5) : 'Time not set', match.group_name, match.round_name || (roundNo(match) < 9999 ? `Round ${roundNo(match)}` : ''), match.venue].filter(Boolean).join(' · ');
      return <Link key={match.id} to={`/matches/${encodeURIComponent(match.id)}?workspace=organizer`} className="flex min-h-20 items-center gap-3 rounded-xl border border-border bg-card p-4 hover:border-primary/50">
        <div className="min-w-0 flex-1">
          {[[match.home_team_id, match.home_team_name || match.home_name || 'Home', match.home_score], [match.away_team_id, match.away_team_name || match.away_name || 'Away', match.away_score]].map(([id, name, sc], i) => (
            <div key={i} className="flex items-center gap-2 py-0.5"><TeamCrest id={id} name={name} size={24} /><span className="min-w-0 flex-1 truncate text-sm font-semibold">{name}</span>{showScore && <b className="text-sm">{sc}</b>}</div>
          ))}
          <p className="mt-1 text-xs text-muted-foreground">{meta} · <span className={isLiveMatch(match) ? 'text-red-400' : ''}>{match.status || 'Scheduled'}</span></p></div><ArrowRight className="h-4 w-4 shrink-0 text-primary" />
      </Link>;
    })}</div>
  </section>)}</div>;
}
