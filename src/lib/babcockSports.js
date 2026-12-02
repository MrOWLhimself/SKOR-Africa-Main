export const BABCOCK_SPORTS = [
  {slug:'football',name:'Football',format:'Goals, lineups and match events',type:'Field sport'},
  {slug:'basketball',name:'Basketball',format:'Quarters, player statistics and box scores',type:'Court sport'},
  {slug:'volleyball',name:'Volleyball',format:'Sets, rotations and match reports',type:'Court sport'},
  {slug:'athletics',name:'Athletics',format:'Track times, field marks and event positions',type:'Track & field'},
  {slug:'swimming',name:'Swimming',format:'Race times, relays and event positions',type:'Aquatics'},
  {slug:'tennis',name:'Tennis',format:'Sets, games and knockout draws',type:'Racket sport'},
  {slug:'table-tennis',name:'Table Tennis',format:'Game scores, singles and doubles draws',type:'Racket sport'},
  {slug:'badminton',name:'Badminton',format:'Game scores, singles and doubles draws',type:'Racket sport'},
  {slug:'scrabble',name:'Scrabble',format:'Round scores, standings and spread',type:'Mind sport'},
];
export const BABCOCK_VENUES = ['Stadium','Swimming pool','Table tennis court','Volleyball court','Basketball court'];
export const BABCOCK_HISTORICAL_REFERENCE = {home:'BUNSA',away:'BUCC',score:'3 : 1',sourceDate:'12/11/2023',source:'https://www.babcock.edu.ng/sports',status:'Awaiting university verification'};
export const BABCOCK_NAV = [['','Overview'],['sports','Sports'],['competitions','Competitions'],['schedule','Schedule'],['results','Results'],['teams','Team BU'],['athletes','Athletes'],['records','Records'],['facilities','Facilities'],['news','Stories']];
export const babcockDate = value => value ? new Date(`${String(value).slice(0,10)}T12:00:00`).toLocaleDateString('en-NG',{day:'numeric',month:'short',year:'numeric'}) : 'Date to be confirmed';
