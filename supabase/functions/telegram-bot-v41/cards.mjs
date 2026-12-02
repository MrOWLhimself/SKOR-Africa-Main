export const SITE = 'https://skor.africa';
export const CHANNEL = 'https://t.me/+-NRSxv1iywQ4Mzhk';
export const escape = value => String(value ?? '').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
export function homeButtons(admin=false) {
  const rows = [
    [{text:'Today\'s matches',callback_data:'v41:today'},{text:'Live scores',callback_data:'v41:live'}],
    [{text:'Competitions',callback_data:'v41:competitions'},{text:'My follows',callback_data:'v41:follows'}],
    [{text:'Alert settings',callback_data:'v41:settings'},{text:'More',callback_data:'v41:more'}],
    [{text:'Open SKOR',web_app:{url:`${SITE}/telegram-app`}}],
  ];
  if (admin) rows.push([{text:'Organizer centre',callback_data:'legacy:admin'}]);
  return rows;
}
export function moreCard() {
  return {text:'<b>Explore SKOR Africa</b>\n\nFind clubs, athletes, trials and stories. For completed editions, open the archive.',rows:[
    [{text:'Clubs',url:`${SITE}/clubs`},{text:'Athletes',url:`${SITE}/players`}],
    [{text:'Trials',url:`${SITE}/trials`},{text:'Newsroom',url:`${SITE}/newsroom`}],
    [{text:'Past competitions',callback_data:'v41:competitions:past:0'}],
    [{text:'SKOR Telegram channel',url:CHANNEL}],
    [{text:'Home',callback_data:'v41:home'}],
  ]};
}
export function matchCard(title, matches, empty, destination='today') {
  const limited=matches.slice(0,8);
  const text=`<b>${escape(title)}</b>\n\n`+(limited.length?limited.map(m=>{
    const live=['live','half time','halftime','in progress'].includes(String(m.status).toLowerCase());
    const done=['completed','ended','finished','ft','full time'].includes(String(m.status).toLowerCase());
    const score=live||done?`${m.home_score??0} - ${m.away_score??0}`:'vs';
    return `<b>${escape(m.home_team_name)} ${score} ${escape(m.away_team_name)}</b>\n${escape(m.status)}${!done&&m.match_time?` · ${escape(String(m.match_time).slice(0,5))} WAT`:''}`;
  }).join('\n\n'):empty);
  const rows=limited.map(m=>[{text:`${m.home_team_name} v ${m.away_team_name}`.slice(0,60),url:`${SITE}/match-centre?match=${encodeURIComponent(m.id)}`}]);
  rows.push([{text:'Refresh',callback_data:`v41:${destination}`},{text:'Home',callback_data:'v41:home'}]);
  return {text,rows};
}
