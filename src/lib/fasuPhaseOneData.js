export const FASU_ORGANISATION={
  name:'Federation of Africa University Sports',
  french:'Fédération Africaine du Sport Universitaire',
  acronym:'FASU',
  scope:'Continental governing body for university sport in Africa',
  productName:'FASU Digital Games Platform',
  poweredBy:'SKOR Africa',
  founded:1971,
};

export const FASU_CAIRO={name:'FASU Cairo 2026',city:'Cairo',country:'Egypt',status:'Phase 1 + Phase 2 complete prototype',dates:'Official dates to be supplied by FASU'};

export const FASU_NAV=[
  ['Overview','/fasu'],['Federation','/fasu/federation'],['Cairo 2026','/fasu/cairo-2026'],['Games portal','/fasu/cairo-2026/games'],['Profiles','/fasu/profiles'],['Medals & records','/fasu/medals-records'],['Admin console','/fasu/admin'],['Live ops','/fasu/admin/live'],['Scope','/fasu/scope']
];

export const FASU_CAIRO_PUBLIC_NAV=['Overview','Sports','Schedule','Live','Results','Medal table','Universities','Countries','Athletes','Records','News','Media'];

export const FASU_FEDERATION_FACTS=[['1971','Founded'],['40','Member NUSFs'],['5','Regional zones'],['Biennial','FASU Games']];
export const FASU_ZONES=[
  {key:'north',name:'North African Federation of University Sports',short:'NAFUS',members:['Algeria','Angola','Egypt','Libya','Mauritania','Niger','Sudan','Tunisia','Morocco']},
  {key:'west',name:'West Africa University Games',short:'WAUG',href:'/waug',members:['Benin','Burkina Faso',"Cote d’Ivoire",'Ghana','Guinea','Togo','Nigeria','Sierra Leone']},
  {key:'central',name:'FASU Zone Central Africa',short:'FASU ZAC',members:['Cameroon','Central African Republic','Congo','DR Congo','Equatorial Guinea']},
  {key:'south',name:'Confederation of Universities and Colleges Sports Association',short:'CUCSA',members:['Botswana','Lesotho','Madagascar','Malawi','Mauritius','Mozambique','Namibia','South Africa','Eswatini','Zambia','Zimbabwe']},
  {key:'east',name:'Federation of East Africa University Sports',short:'FEAUS',members:['Burundi','Eritrea','Ethiopia','Kenya','Somalia','Tanzania','Uganda']},
];
export const FASU_GAMES_SPORTS=['Athletics','Badminton','Basketball','Chess','Football','Table Tennis','Volleyball','Handball','Swimming','Taekwondo','Karate'];
export const FASU_ARCHIVE_2024={edition:'11th FASU Games',host:'Lagos, Nigeria',universities:68,champion:'American University in Cairo',runnerUp:'Lagos State University',third:'University of Lagos'};

export const FASU_PHASE_ONE_MODULES=[
  ['Federation layer','Permanent FASU organisation, zones, member NUSFs and edition archive.'],
  ['Cairo 2026 edition','Dedicated Games portal connected to the federation layer.'],
  ['Public Games experience','Sports, schedule, live, results, medals, countries, universities, athletes, records, news and media.'],
  ['Identity system','Reusable university, delegation and athlete profiles across editions.'],
  ['Historical archive','Past Games editions and records remain discoverable after closing ceremonies.'],
  ['Official publishing','Public pages only expose records that reach the approved publication state.'],
];

// Illustrative only. No values below are represented as official Cairo 2026 data.
export const FASU_DEMO={
  stats:[['24','Countries'],['68','Universities'],['1,420','Athletes'],['11','Sports']],
  live:[
    {sport:'Football',event:'University Alpha vs University Beta',state:"68'",score:'1 - 0'},
    {sport:'Basketball',event:'University Gamma vs University Delta',state:'Q3 04:32',score:'54 - 51'},
    {sport:'Athletics',event:"Men’s 100m Final",state:'Starts 16:40',score:'8 finalists'},
  ],
  medals:[
    {rank:1,name:'University Alpha',country:'Country A',gold:6,silver:3,bronze:2,total:11},
    {rank:2,name:'University Beta',country:'Country B',gold:4,silver:6,bronze:3,total:13},
    {rank:3,name:'University Gamma',country:'Country C',gold:4,silver:2,bronze:5,total:11},
    {rank:4,name:'University Delta',country:'Country D',gold:3,silver:4,bronze:4,total:11},
  ],
  schedule:[
    {time:'09:00',sport:'Athletics',event:'Women 400m Heats',venue:'Venue A',state:'scheduled'},
    {time:'11:30',sport:'Basketball',event:'Group Stage',venue:'Venue B',state:'scheduled'},
    {time:'14:00',sport:'Volleyball',event:'Quarter-final',venue:'Venue C',state:'scheduled'},
    {time:'17:00',sport:'Football',event:'Semi-final',venue:'Venue D',state:'scheduled'},
  ],
};

export const FASU_PHASE_TWO={
  modules:[
    ['Delegations','Create national delegations, member federation contacts and arrival status.'],
    ['Institutions','Register universities, assign delegation ownership and activate sport entries.'],
    ['Athletes','Bulk import athletes, validate identity, assign institution, sport and event entries.'],
    ['Sports & events','Activate Cairo sports, define disciplines, gender/category, rounds and medal eligibility.'],
    ['Venues','Create venues and competition areas with schedule conflict checks.'],
    ['Schedule','Build, import and publish the master Games programme.'],
    ['Results','Capture results using sport-specific formats and controlled verification states.'],
    ['Medals','Generate institution and country medal tables from official results.'],
    ['Imports','Stage CSV/JSON imports before committing data to the Games database.'],
    ['Audit','Track who created, changed, verified, published or corrected each record.'],
  ],
  roles:['FASU Director','FASU Super Admin','Games Administrator','Sport Administrator','Result Operator','Media Operator','SKOR Technical Admin'],
  resultStates:['Draft','Submitted','Verified','Official'],
};

export const FASU_ADMIN_DEMO={
  readiness:[['40','Member federation slots'],['11','Sport engines'],['4','Result states'],['7','Operator roles'],['10','Operational modules']],
  delegations:[
    {country:'Egypt',zone:'NAFUS',institutions:0,athletes:0,status:'Awaiting official handover'},
    {country:'Nigeria',zone:'WAUG',institutions:0,athletes:0,status:'Awaiting official handover'},
    {country:'Kenya',zone:'FEAUS',institutions:0,athletes:0,status:'Awaiting official handover'},
  ],
  imports:[
    {type:'Universities',format:'CSV / XLSX export',state:'Template ready'},
    {type:'Athletes',format:'CSV / XLSX export',state:'Template ready'},
    {type:'Schedule',format:'CSV / JSON',state:'Template ready'},
    {type:'Results',format:'Sport-specific CSV / API',state:'Staging ready'},
  ],
  workflow:[
    {step:'01',title:'Create / import',copy:'Operator enters or imports a record into the staging layer.'},
    {step:'02',title:'Validate',copy:'Required fields, duplicate identities and schedule conflicts are checked.'},
    {step:'03',title:'Submit',copy:'Sport operator submits the record for verification.'},
    {step:'04',title:'Verify',copy:'Authorized FASU official confirms the result or correction.'},
    {step:'05',title:'Publish',copy:'Official data becomes visible on public Games pages and medal tables.'},
  ],
};
