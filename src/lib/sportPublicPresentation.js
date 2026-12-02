// Presentation only. Rankings and scoring remain the responsibility of the sport engine.
export function sportPublicPresentation(value) {
 const sport=String(value||'').trim().toLowerCase().replace(/[-_]+/g,' ').replace(/\s+/g,' ');
 const football=['football','soccer'].includes(sport);
 let family='general',programme='Schedule',ranking='Rankings',participants='Athletes',unit='Event';
 if(football){family='football';programme='Fixtures';ranking='Standings';participants='Players';unit='Match';}
 else if(['basketball','volleyball','hockey','handball','rugby','futsal','netball'].includes(sport)){family='team';programme='Fixtures';ranking='Standings';participants='Players';unit='Match';}
 else if(['tennis','table tennis','badminton','squash'].includes(sport)){family='racket';programme='Draws and matches';unit='Match';}
 else if(['chess','scrabble'].includes(sport)){family='board';programme='Round pairings';unit='Game';}
 else if(['athletics','swimming'].includes(sport)){family='performance';programme='Events and heats';ranking='Qualification and results';}
 else if(['judo','taekwondo','boxing','wrestling','karate'].includes(sport)){family='combat';programme='Draws and bouts';unit='Bout';}
 else if(sport==='cricket'){family='cricket';programme='Fixtures';ranking='Standings';participants='Players';unit='Match';}
 else if(['esports','e sports'].includes(sport)){family='esports';programme='Series and matches';unit='Series';}
 const focus={team:sport==='basketball'?'Quarters and points':sport==='volleyball'?'Sets and set scores':'Scores and match events',racket:'Singles, doubles, rounds and set scores',board:'Rounds, boards and points',performance:'Heats, qualification and performances',combat:'Categories, rounds and bout results',cricket:'Innings, runs, wickets and overs',esports:'Game titles, series and rounds',general:'Events and confirmed results',football:'Fixtures, goals and standings'}[family];
 return {sport,family,football,programme,ranking,participants,unit,focus,team:['football','team','cricket','esports'].includes(family)};
}
export function publishedScore(match) {
 const status=String(match.status||'').toLowerCase();
 const state=String(match.games_result_status||'').toLowerCase();
 if(['draft','corrected','under_review','under review','rejected'].includes(state)&&!['live','in progress','in_progress','ongoing'].includes(status))return false;
 return ['live','in progress','in_progress','ongoing','completed','finished','full time','full_time','ended'].includes(status)&&match.home_score!=null&&match.away_score!=null;
}
