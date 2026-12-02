export const EKO_COLORS={blue:'#294EA3',green:'#13A653',yellow:'#FFD719',red:'#ED1C24',ink:'#101828',paper:'#F6F8FC'};
export const EKO_GAME={name:'EKO 2026 National Intermediate Games',short:'EKO 2026',dates:'1–15 October 2026',location:'Lagos, Nigeria',athletes:'12,000+',delegations:'36 States + FCT',sports:28,ages:'15–18'};
export const EKO_STATES=[
 {name:'Lagos',code:'LOS',athletes:348,sports:22,status:'Ready',color:'#294EA3'},
 {name:'Ogun',code:'OGN',athletes:286,sports:19,status:'Accreditation',color:'#13A653'},
 {name:'Oyo',code:'OYO',athletes:264,sports:18,status:'Ready',color:'#FFD719'},
 {name:'Rivers',code:'RIV',athletes:251,sports:17,status:'Registration',color:'#ED1C24'},
 {name:'Delta',code:'DEL',athletes:244,sports:18,status:'Ready',color:'#294EA3'},
 {name:'Edo',code:'EDO',athletes:226,sports:16,status:'Accreditation',color:'#13A653'},
 {name:'Kano',code:'KAN',athletes:213,sports:15,status:'Registration',color:'#FFD719'},
 {name:'FCT',code:'FCT',athletes:205,sports:16,status:'Ready',color:'#ED1C24'}
];
export const EKO_SPORTS=[
 'Athletics','Swimming','Football','Basketball','Volleyball','Handball','Hockey','Rugby','Badminton','Table Tennis','Tennis','Squash','Boxing','Wrestling','Judo','Taekwondo','Karate','Weightlifting','Cycling','Gymnastics','Chess','Scrabble','Golf','Archery','Shooting','Canoeing','Rowing','Beach Volleyball'
].map((name,i)=>({name,slug:name.toLowerCase().replaceAll(' ','-'),events:[12,24,2,2,2,2,2,2,5,5,5,5,13,12,14,12,12,12,8,10,2,2,4,10,10,8,8,2][i],status:i<8?'Configured':i<18?'Ready for LOC data':'Demo slot'}));
export const EKO_ATHLETES=[
 {id:'EKO-DEMO-001',name:'Amina Bello',state:'Lagos',sport:'Athletics',event:'100m / 200m',age:17,status:'Accredited'},
 {id:'EKO-DEMO-002',name:'David Okafor',state:'Rivers',sport:'Swimming',event:'50m Freestyle',age:16,status:'Accredited'},
 {id:'EKO-DEMO-003',name:'Mariam Yusuf',state:'Kano',sport:'Taekwondo',event:'-49kg',age:17,status:'Verification'},
 {id:'EKO-DEMO-004',name:'Tobi Adewale',state:'Ogun',sport:'Football',event:'Male Team',age:18,status:'Accredited'},
 {id:'EKO-DEMO-005',name:'Ese Efe',state:'Delta',sport:'Weightlifting',event:'59kg',age:16,status:'Registered'},
 {id:'EKO-DEMO-006',name:'Chiamaka Nwosu',state:'FCT',sport:'Basketball',event:'Female Team',age:17,status:'Accredited'}
];
export const EKO_SCHEDULE=[
 {day:'01 OCT',time:'09:00',sport:'Athletics',event:'Opening heats • 100m',venue:'Teslim Balogun Stadium',status:'Scheduled'},
 {day:'01 OCT',time:'11:30',sport:'Swimming',event:'50m Freestyle heats',venue:'Swimming Complex',status:'Scheduled'},
 {day:'02 OCT',time:'10:00',sport:'Football',event:'Group A • Lagos vs Ogun',venue:'Mobolaji Johnson Arena',status:'Demo fixture'},
 {day:'02 OCT',time:'14:00',sport:'Basketball',event:'Girls Group B',venue:'Indoor Sports Hall',status:'Demo fixture'},
 {day:'03 OCT',time:'12:00',sport:'Taekwondo',event:'-49kg preliminaries',venue:'Combat Sports Hall',status:'Demo fixture'}
];
export const EKO_RESULTS=[
 {sport:'Athletics',event:'Girls 100m • Final',winner:'Amina Bello',state:'Lagos',result:'11.78s',medal:'Gold'},
 {sport:'Swimming',event:'Boys 50m Freestyle • Final',winner:'David Okafor',state:'Rivers',result:'23.91s',medal:'Gold'},
 {sport:'Taekwondo',event:'Girls -49kg • Final',winner:'Mariam Yusuf',state:'Kano',result:'PTF 18–12',medal:'Gold'}
];
export const EKO_MEDALS=[
 {rank:1,state:'Lagos',gold:8,silver:6,bronze:5,total:19},
 {rank:2,state:'Ogun',gold:7,silver:5,bronze:4,total:16},
 {rank:3,state:'Delta',gold:6,silver:6,bronze:3,total:15},
 {rank:4,state:'Rivers',gold:5,silver:4,bronze:5,total:14},
 {rank:5,state:'Oyo',gold:4,silver:5,bronze:4,total:13},
 {rank:6,state:'FCT',gold:3,silver:4,bronze:6,total:13}
];
export const EKO_VENUES=[
 {name:'Teslim Balogun Stadium',area:'Surulere',sports:['Athletics','Ceremonies'],status:'Primary venue'},
 {name:'Mobolaji Johnson Arena',area:'Onikan',sports:['Football'],status:'Demo assignment'},
 {name:'Indoor Sports Hall',area:'Surulere',sports:['Basketball','Volleyball'],status:'Demo assignment'},
 {name:'Swimming Complex',area:'Lagos',sports:['Swimming'],status:'Demo assignment'},
 {name:'Combat Sports Hall',area:'Lagos',sports:['Judo','Taekwondo','Karate'],status:'Demo assignment'}
];
export const EKO_NEWS=[
 {tag:'Games',title:'EKO 2026 digital Games prototype connects competition data to one public experience',time:'Demo story'},
 {tag:'Athletes',title:'Athlete identity can follow a competitor from registration through results and media',time:'Demo story'},
 {tag:'Media',title:'Newsroom contributors and photographers can publish directly into the Games archive',time:'Demo story'}
];
