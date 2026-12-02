export const NUGA_COLORS={green:'#056D16',deep:'#073F1B',red:'#D91F2B',gold:'#D5A72A',ink:'#101828',paper:'#F6FAF7'};
export const NUGA_GAME={name:'28th Nigerian University Games',short:'NUGA UNICAL 2026',tag:'Paradise Games',dates:'14–24 November 2026',location:'University of Calabar, Calabar',universities:'95 anticipated',community:'10,000+',sports:24,edition:'28th'};
export const NUGA_UNIVERSITIES=[
 {name:'University of Calabar',code:'UNICAL',athletes:184,sports:18,status:'Host ready'},
 {name:'University of Lagos',code:'UNILAG',athletes:162,sports:17,status:'Accreditation'},
 {name:'University of Jos',code:'UNIJOS',athletes:151,sports:16,status:'Ready'},
 {name:'University of Ibadan',code:'UI',athletes:144,sports:15,status:'Registration'},
 {name:'Obafemi Awolowo University',code:'OAU',athletes:139,sports:14,status:'Ready'},
 {name:'University of Benin',code:'UNIBEN',athletes:132,sports:14,status:'Accreditation'},
 {name:'University of Nigeria, Nsukka',code:'UNN',athletes:129,sports:13,status:'Registration'},
 {name:'Ahmadu Bello University',code:'ABU',athletes:125,sports:13,status:'Ready'}
];
export const NUGA_SPORTS=[
 ['Athletics',45],['Badminton',7],['Baseball',2],['Basketball',4],['Beach Soccer',2],['Beach Volleyball',2],['Boxing',20],['Chess',7],['Cricket',2],['Esport',4],['Five Aside Hockey',2],['Football',2],['Handball',2],['Hockey',2],['Judo',15],['Karate',14],['Kickboxing',16],['Rowing, Canoe & Sailing',24],['Rugby',2],['Scrabble',3],
 ['Technical programme sport 21',null],['Technical programme sport 22',null],['Technical programme sport 23',null],['Technical programme sport 24',null]
].map(([name,events],i)=>({name,events,slug:name.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,''),status:i<20?'Published programme':'Awaiting official sync'}));
export const NUGA_ATHLETES=[
 {id:'SKR-DEMO-2801',name:'Daniel Etim',university:'UNICAL',sport:'Athletics',event:'100m / 200m',status:'Accredited'},
 {id:'SKR-DEMO-2802',name:'Aisha Garba',university:'ABU',sport:'Badminton',event:'Women Singles',status:'Verified'},
 {id:'SKR-DEMO-2803',name:'Tomi Adeyemi',university:'UNILAG',sport:'Basketball',event:'Women 5x5',status:'Accredited'},
 {id:'SKR-DEMO-2804',name:'Samuel Okoro',university:'UNN',sport:'Football',event:'Men Team',status:'Verification'},
 {id:'SKR-DEMO-2805',name:'Imaobong Ekanem',university:'UNICAL',sport:'Judo',event:'-57kg',status:'Registered'},
 {id:'SKR-DEMO-2806',name:'Musa Ibrahim',university:'UNIJOS',sport:'Chess',event:'Individual',status:'Accredited'}
];
export const NUGA_SCHEDULE=[
 {day:'14 NOV',time:'16:00',sport:'Games',event:'Opening Ceremony',venue:'University of Calabar',status:'Demo schedule'},
 {day:'15 NOV',time:'09:00',sport:'Athletics',event:'100m preliminary rounds',venue:'Main Stadium',status:'Demo schedule'},
 {day:'15 NOV',time:'10:30',sport:'Basketball',event:'UNICAL vs UNILAG',venue:'Indoor Sports Hall',status:'Demo fixture'},
 {day:'16 NOV',time:'11:00',sport:'Football',event:'UNN vs UNIJOS',venue:'Football Pitch A',status:'Demo fixture'},
 {day:'16 NOV',time:'14:00',sport:'Judo',event:'Women -57kg preliminaries',venue:'Combat Sports Hall',status:'Demo event'}
];
export const NUGA_RESULTS=[
 {sport:'Athletics',event:'Men 100m Final',winner:'Daniel Etim',university:'UNICAL',result:'10.41s',medal:'Gold'},
 {sport:'Badminton',event:'Women Singles Final',winner:'Aisha Garba',university:'ABU',result:'2–1',medal:'Gold'},
 {sport:'Chess',event:'Individual Round 7',winner:'Musa Ibrahim',university:'UNIJOS',result:'1–0',medal:'Demo result'}
];
export const NUGA_MEDALS=[
 {rank:1,university:'UNICAL',gold:8,silver:5,bronze:7,total:20},
 {rank:2,university:'UNILAG',gold:7,silver:7,bronze:4,total:18},
 {rank:3,university:'UNIJOS',gold:6,silver:5,bronze:6,total:17},
 {rank:4,university:'OAU',gold:5,silver:6,bronze:5,total:16},
 {rank:5,university:'UI',gold:5,silver:4,bronze:6,total:15},
 {rank:6,university:'ABU',gold:4,silver:5,bronze:4,total:13}
];
export const NUGA_NEWS=[
 {tag:'Games',title:'One digital record can follow every NUGA result beyond Calabar 2026',time:'Prototype story'},
 {tag:'Athletes',title:'Permanent SKOR IDs connect university athletes to verified competition history',time:'Prototype story'},
 {tag:'Media',title:'NUGA contributors can publish stories and galleries against official Games data',time:'Prototype story'}
];
