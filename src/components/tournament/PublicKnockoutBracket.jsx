import React from 'react';
import { Link } from 'react-router-dom';
import { knockoutLabels, knockoutRoundRank, THIRD_PLACE } from '@/lib/knockoutRounds';

const norm = (value) => String(value || '').toLowerCase();
const sortMatches = (matches = []) => [...matches].sort((a, b) =>
  Number(a.round_number || 0) - Number(b.round_number || 0) ||
  String(a.match_label || '').localeCompare(String(b.match_label || ''), undefined, {numeric:true}) ||
  (a.match_date || '').localeCompare(b.match_date || '') ||
  (a.match_time || '').localeCompare(b.match_time || '') ||
  Number(a.round_number || 0) - Number(b.round_number || 0)
);

// Rounds in playing order (shared helper); the third-place match comes just before the final.
const roundRank = knockoutRoundRank;

export default function PublicKnockoutBracket({ matches = [] }) {
  const labels = knockoutLabels(matches);
  const groups = {};
  matches.forEach((match) => {
    if (!labels.has(match.id)) return;
    (groups[labels.get(match.id)] ??= []).push(match);
  });

  const rounds = Object.keys(groups).sort((a, b) => roundRank(a) - roundRank(b));

  if (!rounds.length) {
    return (
      <div className="py-14 text-center text-white/35">
        Knockout bracket will appear here when knockout matches are available.
      </div>
    );
  }

  const firstRoundCount = Math.max(1, ...rounds.map((round) => groups[round]?.length || 0));
  const desktopBodyHeight = Math.max(280, firstRoundCount * 180);

  return (
    <div className="w-full overflow-x-auto pb-5">
      <div className="min-w-0 md:min-w-max">
        {/* Desktop / tablet bracket */}
        <div className="hidden md:flex md:items-start md:gap-9 lg:gap-12">
          {rounds.map((round, roundIndex) => {
            const roundMatches = sortMatches(groups[round]);
            const isLast = roundIndex === rounds.length - 1;

            return (
              <section key={round} className="w-[300px] shrink-0 lg:w-[330px]">
                <RoundHeading round={round} />

                <div
                  className="relative flex flex-col justify-around"
                  style={{ minHeight: `${desktopBodyHeight}px` }}
                >
                  {roundMatches.map((match, matchIndex) => (
                    <MatchCard
                      key={match.id}
                      match={match}
                      showConnector={!isLast && !['Final', THIRD_PLACE].includes(round) && !round.startsWith('Playoffs')}
                      roundIndex={roundIndex}
                      matchIndex={matchIndex}
                      matchCount={roundMatches.length}
                    />
                  ))}
                </div>
              </section>
            );
          })}
        </div>

        {/* Mobile bracket */}
        <div className="space-y-8 md:hidden">
          {rounds.map((round) => (
            <section key={round}>
              <RoundHeading round={round} />
              <div className="space-y-4">
                {sortMatches(groups[round]).map((match) => (
                  <MatchCard key={match.id} match={match} />
                ))}
              </div>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}

function RoundHeading({ round }) {
  return (
    <div className="mb-5 flex items-center gap-3">
      <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-[#BFFE00] shadow-[0_0_14px_rgba(191,254,0,.32)]" />
      <h3 className="font-heading text-2xl tracking-wide text-white lg:text-[28px]">
        {round}
      </h3>
    </div>
  );
}

function MatchCard({ match, showConnector = false }) {
  const target = `/matches/${encodeURIComponent(match.id)}`;
  const home = match.home_team_short_code || match.home_team_short_name || match.home_team_name || match.home_placeholder || 'TBD';
  const away = match.away_team_short_code || match.away_team_short_name || match.away_team_name || match.away_placeholder || 'TBD';
  const scheduled = ['scheduled', 'upcoming', 'pending', 'draft', 'cancelled', 'canceled'].includes(norm(match.status));
  return (
    <div className="relative w-full">
      <Link
        to={target}
        aria-label={`Open ${home} vs ${away} match`}
        className="block rounded-[24px] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#BFFE00]/70"
      >
      <div className="rounded-[24px] border border-white/10 bg-[#161B22] px-5 py-5 shadow-[0_18px_44px_rgba(0,0,0,.16)] transition-all hover:-translate-y-0.5 hover:border-[#BFFE00]/35 hover:shadow-[0_20px_48px_rgba(0,0,0,.22)] lg:px-6">
        <div className="mb-5 text-[11px] font-medium tracking-[.02em] text-white/30">
          {match.match_label && <span>{match.match_label} · </span>}
          {[match.match_date, match.match_time].filter(Boolean).join(' ') || 'Date and time TBA'}
          {match.status && <span> · {match.status}</span>}
        </div>

        <Team name={home} score={scheduled ? null : match.home_score} />
        <div className="my-3 h-px bg-white/[.06]" />
        <Team name={away} score={scheduled ? null : match.away_score} />

        {!scheduled && match.went_to_pens && (
          <div className="mt-4 rounded-xl border border-[#BFFE00]/10 bg-[#BFFE00]/[.04] px-3 py-2 text-[10px] font-semibold text-[#BFFE00]">
            Penalties: {match.home_score_pens ?? match.home_penalty_score ?? '–'}–{match.away_score_pens ?? match.away_penalty_score ?? '–'}
          </div>
        )}
      </div>
      </Link>

      {showConnector && (
        <div className="pointer-events-none absolute left-full top-1/2 hidden h-px w-9 -translate-y-1/2 bg-[#BFFE00]/30 md:block lg:w-12" />
      )}
    </div>
  );
}

function Team({ name, score }) {
  return (
    <div className="flex min-h-[34px] items-center justify-between gap-4">
      <span className="min-w-0 flex-1 truncate text-[15px] font-semibold text-white lg:text-base">
        {name || 'TBD'}
      </span>
      <span className="font-heading text-[30px] leading-none text-[#BFFE00]">
        {score ?? '–'}
      </span>
    </div>
  );
}
