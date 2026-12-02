// Sport engines on SKOR Africa: one source for the /sports pages, the crawler pages (public/sport-engines.json,
// generated at build by scripts/build-sport-pages.mjs), the sitemap and the About / Discover pages.
// Plain data only (no imports) so Node and PHP can read it.

export const SPORT_ENGINES = [
  {
    slug: "football", name: "Football", family: "Team sport", icon: "⚽", status: "Live", dbSports: ["football", "soccer"],
    tagline: "Run a football competition like a professional league.",
    summary: [
      "SKOR Africa runs football competitions from registration to the final whistle: club and player registration with organiser approval, verified player passes, fixtures, match-day lineups, live match recording and automatic league tables.",
      "Every goal, assist, card and substitution is recorded with the minute, so player statistics, top scorer races, team form and records build themselves. 11-a-side, 7-a-side and 5-a-side rules are supported.",
    ],
    console: ["Match Desk with a live clock and possession", "Goals, assists, cards with reasons, substitutions, penalties and shootouts", "Lineups submitted by clubs and approved by the organiser", "Man of the Match with fan voting"],
    stats: ["Goals, assists, clean sheets, saves", "Cards, fair play and suspensions served", "Player ratings, appearances and minutes", "Team form, head-to-head and records"],
    reports: ["Official match sheet", "League table and knockout bracket", "Top scorers and season awards", "Shareable match graphics"],
    formats: ["League", "Groups and knockout", "Knockout with third-place match", "11-a-side, 7-a-side (6 + GK), 5-a-side (4 + GK)"],
    faq: [
      ["Can a school or community league use SKOR for football?", "Yes. Organisers create the competition, open registration and approve each player; every approved player gets a profile and a player pass."],
      ["How is the league table calculated?", "From the official results: points for a win, draw and loss as the organiser sets them, then goal difference, goals scored and head-to-head."],
      ["Can fans follow matches live?", "Yes. Every match has a live page with the score, timeline, lineups and statistics, plus predictions and fan Man of the Match."],
    ],
  },
  {
    slug: "basketball", name: "Basketball", family: "Team sport", icon: "🏀", status: "Live", dbSports: ["basketball"],
    tagline: "A FIBA-standard stat console and box score for every game.",
    summary: [
      "The SKOR basketball stat console records every action with the game clock: shots made and missed with location, rebounds, assists, steals, blocks, turnovers, fouls and substitutions.",
      "From that log SKOR produces a full FIBA box score live, with minutes, plus/minus, efficiency, scoring by 5-minute intervals, points in the paint, second chance and fast break points, biggest lead, lead changes and time with lead.",
    ],
    console: ["Game clock with quarters and overtime", "Tap a player, then the action (or the reverse)", "Assist, rebound, block, foul type and fouled player prompts", "Shot chart with automatic 2PT / 3PT and paint", "Team fouls with penalty marker, coach technicals", "Quick +1 / +2 / +3 scoring for smaller leagues"],
    stats: ["Points, FG / 2P / 3P / FT made-attempted and %", "Offensive, defensive and total rebounds", "Assists, steals, blocks, turnovers, fouls drawn", "Minutes, +/- and efficiency"],
    reports: ["SKOR-branded FIBA box score (print / PDF)", "Crew chief, umpires, coaches and captains on the report", "Live box score on the match page", "Premium shareable scoreboard"],
    formats: ["League", "Groups and knockout", "Four 10-minute quarters (configurable) with overtime"],
    faq: [
      ["Does SKOR produce a FIBA box score?", "Yes. The stat console records every action and the box score, minutes, +/- and team statistics are calculated from it automatically."],
      ["Do I need a laptop to keep stats?", "No. The console works on a phone, tablet or laptop; on a laptop the space bar starts and stops the clock."],
      ["Can a small league keep only the score?", "Yes. Quick scoring adds +1, +2 or +3 for a team, with the scorer optional."],
    ],
  },
  {
    slug: "basketball-3x3", name: "3x3 Basketball", family: "Team sport", icon: "🏀", status: "Live", dbSports: ["basketball 3x3", "3x3 basketball"],
    tagline: "FIBA 3x3 rules built in: first to 21 or 10 minutes.",
    summary: [
      "3x3 basketball runs on the same stat console as basketball with the 3x3 rules applied: inside-the-arc shots are worth 1 point, beyond the arc 2, one 10-minute period, first to 21 wins and overtime goes to the first team to score 2.",
      "Team fouls give free throws from the 7th foul. The FIBA 3x3 box score is produced live and can be printed or shared.",
    ],
    console: ["1PT / 2PT / FT buttons", "Automatic full time at 21", "Overtime: first to score 2", "3 on court, squad of 4"],
    stats: ["Points, 1PT / 2PT / FT made-attempted", "Rebounds, assists, steals, blocks, turnovers", "Minutes and +/-"],
    reports: ["FIBA 3x3 box score (print / PDF)", "Live box score on the match page"],
    formats: ["Pools and knockout", "One 10-minute period"],
    faq: [["Is 3x3 scored differently on SKOR?", "Yes: 1 point inside the arc, 2 beyond, and the game ends automatically at 21 or when overtime is won by 2 points."]],
  },
  {
    slug: "volleyball", name: "Volleyball", family: "Team sport", icon: "🏐", status: "Live", dbSports: ["volleyball"],
    tagline: "Rotations, every rally and an FIVB-style box score.",
    summary: [
      "The volleyball console follows the starting six in rotation order and the libero, so the server is known on every rally. Kills, blocks, aces, serve and attack errors, faults, receptions and digs are recorded as they happen.",
      "League tables use the FIVB points system: 3 points for a 3-0 or 3-1 win, 2 and 1 for a 3-2, ranked by matches won, set ratio and point ratio.",
    ],
    console: ["Starting six (I-VI) and libero per set", "Court view that rotates on side-outs", "Kill with setter assist, block with up to 3 blockers", "Ace and serve error credited to the server automatically", "Reception grades, digs, substitutions and timeouts"],
    stats: ["Points (attack, block, serve)", "Attack kills, errors, attempts and efficiency %", "Serve aces, errors, attempts", "Reception excellent, errors, efficiency; digs; set assists"],
    reports: ["SKOR-branded volleyball match report (print / PDF)", "Set scores with durations, timeouts and substitutions", "Referees, scorer, coaches and captain on the report"],
    formats: ["League with FIVB points", "Pools and knockout", "Best of 5 (25 points, deciding set 15) or best of 3"],
    faq: [
      ["How does SKOR rank volleyball teams?", "With the FIVB system: 3-0 / 3-1 wins earn 3 points, a 3-2 win earns 2 and the loser 1; ties are split by matches won, set ratio and point ratio."],
      ["Does the console track rotation?", "Yes. Enter the starting six in rotation order and SKOR rotates the team on every side-out, so aces and serve errors go to the right server."],
    ],
  },
  {
    slug: "beach-volleyball", name: "Beach Volleyball", family: "Team sport", icon: "🏐", status: "Live", dbSports: ["beach volleyball"],
    tagline: "Pairs, serving order and set-by-set scoring.",
    summary: ["Beach volleyball uses the volleyball console for pairs: serving order alternates between the two players, and every rally is recorded with the player. Sets go to 21 with a deciding set to 15.", "Tables follow the FIVB points system."],
    console: ["Pair lineup with serving order", "Kills, blocks, aces and errors per player", "Timeouts"], stats: ["Points by type", "Serve and attack efficiency"], reports: ["Match report (print / PDF)"],
    formats: ["Pools and knockout", "Best of 3 (21, 21, 15)"],
    faq: [["Is beach volleyball supported?", "Yes, as pairs with alternating serve order and FIVB scoring."]],
  },
  {
    slug: "tennis", name: "Tennis", family: "Racket sport", icon: "🎾", status: "Live", dbSports: ["tennis"],
    tagline: "Point-by-point tennis with serve statistics and break points.",
    summary: [
      "Tennis on SKOR is scored point by point with the real rules: 15-30-40, deuce and advantage, tiebreaks and an optional match tiebreak. The console knows who is serving and records first and second serves.",
      "Statistics come out like a professional tournament: aces, double faults, first serve in, points won on first and second serve, break points won and saved, winners and unforced errors.",
    ],
    console: ["Fault (1st serve) and double fault", "Ace, winner, unforced and forced error", "Tiebreaks and match tiebreak", "Singles and doubles"],
    stats: ["Aces, double faults, 1st serve in %", "1st and 2nd serve points won", "Break points won and saved", "Service and return points won, winners, errors"],
    reports: ["SKOR-branded tennis match report (print / PDF)", "Team tie report (singles and doubles rubbers)"],
    formats: ["Knockout draw", "Round robin", "Team ties: Davis Cup style, 2 singles + 1 doubles"],
    faq: [
      ["Does SKOR track break points?", "Yes. Break points are detected from the score on every point, so break points won and saved are counted automatically."],
      ["Can athletes enter a tennis tournament themselves?", "Yes. Athletes register for singles, doubles or mixed doubles and the organiser approves each entry."],
    ],
  },
  {
    slug: "table-tennis", name: "Table Tennis", family: "Racket sport", icon: "🏓", status: "Live", dbSports: ["table tennis"],
    tagline: "Games to 11, service rotation and team ties.",
    summary: ["Table tennis is scored rally by rally to 11 with service changing every two points and every point at 10-10. Singles, doubles and team ties (several matches between two teams) are supported.", "Statistics show points won on serve and on receive, winners, errors and longest runs."],
    console: ["Rally scoring with automatic service rotation", "Winner, service ace, unforced error, service fault", "Timeouts", "Team tie console with rubbers"],
    stats: ["Points won on serve and receive", "Winners and errors", "Longest run"], reports: ["Match report (print / PDF)", "Team tie report"],
    formats: ["Knockout", "Groups", "Team ties: 5 singles, Olympic, Corbillon"],
    faq: [["Does SKOR support table tennis team matches?", "Yes. Choose a format such as Olympic (doubles + 4 singles) and enter each rubber; the tie score and table update automatically."]],
  },
  {
    slug: "badminton", name: "Badminton", family: "Racket sport", icon: "🏸", status: "Live", dbSports: ["badminton"],
    tagline: "Rally scoring to 21 with singles, doubles and team ties.",
    summary: ["Badminton is scored rally by rally to 21 (cap 30). Singles, doubles, mixed doubles and team events in the Thomas / Uber Cup or mixed team format are supported."],
    console: ["Rally scoring", "Smash, winner, errors and service faults", "Team tie console"], stats: ["Points on serve and receive", "Winners and errors"], reports: ["Match report", "Team tie report"],
    formats: ["Knockout", "Groups", "Team ties: 3 singles + 2 doubles, mixed team"],
    faq: [["Is mixed doubles supported?", "Yes, both as a single event and as part of a mixed team tie."]],
  },
  {
    slug: "squash", name: "Squash", family: "Racket sport", icon: "🎾", status: "Live", dbSports: ["squash"],
    tagline: "Point-a-rally squash, best of five games.",
    summary: ["Squash uses point-a-rally scoring to 11 (win by 2), best of five games. Team events in 3 or 5 strings are supported."],
    console: ["Rally scoring", "Winner, stroke, error and conduct", "Team strings"], stats: ["Points won", "Winners and errors"], reports: ["Match report", "Team tie report"],
    formats: ["Knockout", "Groups", "Team strings of 3 or 5"],
    faq: [["What scoring does SKOR use for squash?", "World Squash point-a-rally scoring: games to 11, win by 2, best of five."]],
  },
  {
    slug: "athletics", name: "Athletics", family: "Track and field", icon: "🏃", status: "Live", dbSports: ["athletics"],
    tagline: "Heats, finals, field attempts, records and medal tables.",
    summary: [
      "SKOR runs athletics meets: athlete registration with bib numbers, events and rounds, heats and finals, lane draws, track times and field attempts with wind readings, relays and championship points.",
      "Qualification works across heats (Q by place, q fastest losers), meet records and personal bests are flagged automatically when the wind is legal, and the medal table and team points update as results come in.",
    ],
    console: ["Heats and finals with lane draw", "Field attempts (X for foul, - for pass) with countback", "Wind readings and legality", "Relays", "DNS / DNF / DQ / NM"],
    stats: ["Times and marks", "Personal bests and meet records", "Championship points and medals by team"],
    reports: ["SKOR-branded start lists", "Results report with medal table (print / PDF)"],
    formats: ["Track, field, road, relays", "Heats, semi-finals and finals"],
    faq: [
      ["Can SKOR handle qualification from heats?", "Yes. The first places in each heat qualify (Q) and the fastest losers fill the remaining places (q); qualifiers are added to the next round with a lane draw."],
      ["Are records detected automatically?", "Yes. A better mark than the meet record or the athlete's personal best is flagged, but only when the wind is legal (+2.0 m/s or less)."],
    ],
  },
  {
    slug: "scrabble", name: "Scrabble", family: "Board game", icon: "🔤", status: "Live", dbSports: ["scrabble"],
    tagline: "Pairings, game points and spread standings.",
    summary: ["Scrabble tournaments run round by round with pairings, game scores, wins and spread, and live standings."],
    console: ["Round pairings", "Game scores"], stats: ["Wins, spread, average score"], reports: ["Standings"], formats: ["Swiss or round robin"],
    faq: [["How are Scrabble standings ranked?", "By wins, then cumulative spread."]],
  },
];

export const MORE_SPORTS = ["Taekwondo", "Judo", "Boxing", "Karate", "Wrestling", "Chess", "Ayo", "Esports", "Handball", "Futsal", "Hockey", "Netball", "Swimming"];

export const PLATFORM_FEATURES = [
  ["Competition setup", "League, groups, knockout and team ties in minutes, with the sport's rules built in."],
  ["Registration and approval", "Clubs, teams and individual athletes register online; organisers approve every player."],
  ["Player identity", "Every approved player gets a profile and a verified player pass that follows their career."],
  ["Live consoles", "Match Desk consoles for football, basketball, volleyball, racket sports and athletics."],
  ["Official reports", "SKOR-branded box scores, match reports, start lists and results, ready to print or share."],
  ["Fans and sponsors", "Live match pages, predictions, polls, fan Man of the Match and sponsor placements."],
];
