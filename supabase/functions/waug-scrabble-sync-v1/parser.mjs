// Parse TSH's data assignment as JSON. Never execute source JavaScript.
export function parseFeed(raw) {
  const text = raw.trim().replace(/^newt\s*=\s*/, '').replace(/;\s*$/, '')
    .replace(/("(?:\\.|[^"\\])*")|\bundefined\b/g, (s, quoted) => quoted || 'null');
  const feed = JSON.parse(text);
  const division = feed.divisions?.find(d => d.name === 'A');
  if (!division || !Array.isArray(division.players)) throw Error('Missing division A');
  const players = division.players.filter(Boolean);
  if (!players.length || players.length > 500) throw Error('Invalid player count');
  for (const p of players) {
    if (!Number.isInteger(p.id) || p.id < 1 || !p.name || !Array.isArray(p.scores) || !Array.isArray(p.pairings)) throw Error('Invalid player');
  }
  if (new Set(players.map(p => p.id)).size !== players.length) throw Error('Duplicate player IDs');
  return {players, config: feed.config};
}
export function parsePairings(html, round, players) {
  if (!new RegExp(`Round\\s+${round}\\s+Ranked Pairings`, 'i').test(html)) return [];
  const known = new Set(players.map(p => p.id));
  const rows = [];
  for (const tr of html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const ids = [...tr[1].matchAll(/class=["']?id["']?\s*>#(\d+)/gi)].map(m => Number(m[1]));
    if (!ids.length) continue;
    if (ids.some(id => !known.has(id)) || ids.length > 2 || ids[0] === ids[1]) throw Error('Unknown pairing identity');
    const board = tr[1].match(/class="board left"\s*>(\d+)</);
    rows.push({round, home: ids[0], away: ids[1] || 0, board: board ? Number(board[1]) : null});
  }
  if (new Set(rows.flatMap(r => [r.home, r.away].filter(Boolean))).size !== rows.flatMap(r => [r.home, r.away].filter(Boolean)).length) throw Error('Duplicate round participant');
  return rows;
}
export function normalize(feed, htmlRounds = []) {
  const byId = new Map(feed.players.map(p => [p.id, p]));
  const rounds = new Map();
  for (const p of feed.players) p.pairings.forEach((opp, i) => {
    if (!Number.isInteger(opp)) return;
    const other = byId.get(opp);
    if (opp && (!other || other.pairings[i] !== p.id)) throw Error('Non-reciprocal pairing');
    if (opp && p.id > opp) return;
    rounds.set(`${i + 1}:${[p.id, opp].sort((a,b)=>a-b).join(':')}`, {round:i+1,home:p.id,away:opp,board:p.etc?.board?.[i]||null});
  });
  for (const row of htmlRounds.flat()) {
    const key = `${row.round}:${[row.home,row.away].sort((a,b)=>a-b).join(':')}`;
    const sameRound = [...rounds.values()].filter(r => r.round === row.round);
    if (sameRound.some(r => (r.home===row.home || r.away===row.home || (row.away && (r.home===row.away || r.away===row.away))) && `${r.round}:${[r.home,r.away].sort((a,b)=>a-b).join(':')}` !== key)) throw Error('Feed and HTML pairing disagree');
    if (!rounds.has(key)) rounds.set(key,row);
  }
  const matches = [], byes = [];
  for (const row of rounds.values()) {
    const r = row.away && row.home > row.away ? {...row, home:row.away, away:row.home} : row;
    const h = byId.get(r.home), a = byId.get(r.away), i = r.round-1;
    const hs = Number.isFinite(h.scores[i]) ? h.scores[i] : null;
    if (!r.away) {byes.push({...r,score:hs});continue;}
    const as = Number.isFinite(a.scores[i]) ? a.scores[i] : null;
    const complete = hs !== null && as !== null;
    const epoch = Math.max(h.etc?.rtime?.[i] || 0,a.etc?.rtime?.[i] || 0);
    matches.push({...r,external_id:`A:${r.round}:${[r.home,r.away].sort((a,b)=>a-b).join(':')}`,home_score:complete?hs:null,away_score:complete?as:null,status:complete?'completed':'scheduled',source_timestamp:complete&&epoch?new Date(epoch*1000).toISOString():null});
  }
  const rankRound = Math.max(0,...feed.players.map(p=>Math.max(0,(p.etc?.rrank?.length||1)-1)));
  const players = feed.players.map(p => {
    const results=matches.filter(m=>m.status==='completed'&&(m.home===p.id||m.away===p.id));
    let wins=0,losses=0,draws=0,spread=0;
    for(const m of results){const diff=m.home===p.id?m.home_score-m.away_score:m.away_score-m.home_score;spread+=diff;if(diff>0)wins++;else if(diff<0)losses++;else draws++;}
    const credits=byes.filter(b=>b.home===p.id&&b.score!==null);
    for(const b of credits){spread+=b.score;if(b.score>0)wins++;else if(b.score<0)losses++;else draws++;}
    const lastRound=Math.max(0,...results.map(m=>m.round),...credits.map(b=>b.round));
    return {external_id:String(p.id),name:p.name.trim(),team:p.etc?.team?.[0],standings:{played:results.length+credits.length,wins,losses,draws,spread,rank:rankRound?(p.etc?.rrank?.[rankRound]||null):null,rank_round:rankRound,last_round:lastRound,byes:credits}};
  });
  return {players,matches,byes,source_round_limit:feed.config?.max_rounds||null};
}
