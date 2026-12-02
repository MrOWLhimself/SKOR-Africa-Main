import { readFileSync } from 'node:fs';

const source = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const checks = [
  ['Tournament and Competition load the same public bundle',
    source('src/pages/TournamentView.jsx').includes('getPublicTournamentBundle(tournamentId)')
      && source('src/lib/competitionRegistry.js').includes('getPublicTournamentBundle(tournamentId)')],
  ['Public bundle contains no tournament-specific standings branch',
    !/tournamentId\s*===\s*['"]/.test(source('src/lib/publicTournamentBundle.js'))],
  ['Tournament does not merge raw events into public statistics again',
    !source('src/pages/TournamentView.jsx').includes('mergeTournamentPlayerStats(')
      && !source('src/pages/CompetitionSite.jsx').includes('mergeTournamentPlayerStats(')],
  ['Competition and tournament consume the same stage-aware standings selector',
    source('src/lib/publicTournamentProjection.js').includes('currentStageId')
      && !source('src/components/tv/TVTable.jsx').includes("tournamentId === '1xcup-2026-tournament'")],
  ['Match recalculation preserves stage standings',
    source('supabase/migrations/20260929090000_tournament_stage_standings_sync.sql')
      .includes('delete from public.standings where tournament_id=p_tournament_id and stage_id is null;')],
];
for (const [name, passes] of checks) {
  if (!passes) throw new Error(`Competition sync audit failed: ${name}`);
}
console.log(`Competition sync source audit passed: ${checks.length} checks.`);
