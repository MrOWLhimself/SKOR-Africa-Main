import { SITE_ORIGIN, canonicalUrl, canonicalPath } from '@/lib/siteUrl';
export const SITE_URL = SITE_ORIGIN;
export const DEFAULT_SEO = {
  title: 'SKOR Africa | African Sports Competition Data & Digital Infrastructure',
  description: 'SKOR Africa connects competitions, athletes, results, media, accreditation and sports data in one digital infrastructure platform for African sport.',
  image: `${SITE_URL}/icon-512.png`,
  type: 'website',
  robots: 'index,follow,max-image-preview:large,max-snippet:-1,max-video-preview:-1',
};

const exact = {
  '/': ['SKOR Africa | African Sports Competition Data & Digital Infrastructure','Competition operations, athlete identity, live results, media, analytics and permanent sports records for African sport.'],
  '/discover': ['Discover African Sports Competitions | SKOR Africa','Discover competitions, teams, athletes, results and sports experiences across SKOR Africa.'],
  '/competitions': ['Competition Directory | SKOR Africa','Search leagues, tournaments and multi-sport Games registered on SKOR Africa.'],
  '/search': ['Search Players, Competitions, Clubs & Sports Media | SKOR Africa','Search SKOR Africa for athletes, clubs, competitions, newsroom stories, media and verified sports records.'],
  '/news': ['SKOR News: African campus and grassroots sport | SKOR Africa','Match reports, features and analysis from African campus and grassroots sport, built from the official match record.'],
  '/news/reports': ['SKOR Reports | Official competition reports to read and download','Technical reports, season reviews, awards and statistics reports published by competition organisers on SKOR Africa. Read every report online and download the PDF.'],
  '/media': ['SKOR Media | African Sports Photography & Licensing','Discover sports photographs, athlete galleries, competition media, downloads and licensed images from SKOR Africa.'],
  '/players': ['African Athlete & Player Directory | SKOR Africa','Discover athlete profiles, competition history, results, records and verified SKOR identities.'],
  '/clubs': ['African Sports Clubs Directory | SKOR Africa','Discover clubs, teams, competitions, player records and official club pages on SKOR Africa.'],
  '/match-centre': ['Live Match Centre | SKOR Africa','Follow fixtures, results, match events and competition data across SKOR Africa.'],
  '/rankings': ['Sports Rankings | SKOR Africa','Explore competition rankings, standings and performance data from African sports competitions.'],
  '/compare': ['Player Comparison and Club Head-to-Head | SKOR Africa','Compare African football players using verified performance records and explore club head-to-head results, goals and form.'],
  '/records': ['Competition Records | SKOR Africa','Explore verified competition records, achievements and historical sports data on SKOR Africa.'],
  '/hall-of-fame': ['Competition Hall of Fame | SKOR Africa','Discover champions, record holders and recognised achievements across SKOR Africa competitions.'],
  '/scout': ['Player Scouting & Talent Discovery | SKOR Africa','Discover verified athlete identities, competition records and performance data for sports scouting.'],
  '/plans': ['Free and Premium plans | SKOR Africa','What is free on SKOR Africa for fans, players, clubs, organisers and scouts, and what SKOR+, Athlete Pro and organiser plans add.'],
  '/app': ['Get the SKOR Africa app | Free on Android, iPhone and computer','Install SKOR Africa free with no app store: live scores, goal alerts, fixtures and your competitions, fast on any network.'],
  '/pricing': ['SKOR Africa Pricing | Competition Technology','Plans for competition organisers using SKOR Africa for sports data, operations, media and reporting.'],
  '/about': ['About SKOR Africa | Sports Data & Digital Infrastructure','Learn about SKOR Africa and its mission to give African competitions, athletes and sporting records a permanent digital home.'],
  '/write-for-skor': ['Write for SKOR Africa | Sports writers and campus journalists wanted','Report on African grassroots, school, university and community sport under your own name. Apply to write for the SKOR Africa Newsroom.'],
  '/campus-reps': ['SKOR Campus Reps | Represent SKOR Africa at your university','Bring your campus competitions onto SKOR, make sure every result is recorded and tell the stories of your campus sport. Apply to be a SKOR Campus Rep.'],
  '/editorial-policy': ['Editorial Standards and Corrections | SKOR Africa Newsroom','Who publishes the SKOR Africa Newsroom, how match reports and stories are made and checked, our independence rules and how to request a correction.'],
  '/contact': ['Contact SKOR Africa','Contact SKOR Africa about competition technology, sports data, media infrastructure and partnerships.'],
  '/partnerships': ['Sponsorship and Brand Partnerships | SKOR Africa','Reach football fans, players, clubs and competition communities through live matches, content, fan campaigns, activations and measured sponsor reporting.'],
  '/help': ['SKOR Africa Help Centre','Help for athletes, organisers, clubs, contributors and users of SKOR Africa.'],
  '/referees': ['Referee Directory | SKOR Africa','Explore referee profiles, appointments and verified competition-official records on SKOR Africa.'],
  '/coaches': ['Coach Directory | SKOR Africa','Discover coach profiles and verified competition records across SKOR Africa.'],
  '/sport-history': ['African Sports History & Archives | SKOR Africa','Explore historical competition records and preserved sports data across SKOR Africa.'],
  '/institutions': ['SKOR Institution Network | University Sports Across Africa','Discover active Institutions, sports, athletes, teams, competitions and external representation recorded on SKOR Africa.'],
  '/institution-compare': ['Compare Institutions | SKOR Africa','Compare SKOR-recorded Institution sport participation and activity with clear scope and coverage.'],
  '/sports-schedule': ['Today on SKOR | Sports Schedule','Fixtures and multi-sport events across canonical SKOR competitions and existing Sports Engines.'],
  '/live': ['Live on SKOR | Live Sports','Follow active matches and multi-sport events across SKOR Africa.'],
  '/results': ['Latest Sports Results | SKOR Africa','Published results across SKOR competitions, Institutions and sports.'],
  '/athletes': ['Athlete Discovery Network | SKOR Africa','Find canonical public athlete profiles across Institutions, clubs, teams and competitions.'],
  '/institution-rankings': ['Institution Sports Rankings | SKOR Africa','Versioned, transparent Institution rankings built from verified SKOR-recorded data with coverage shown.'],
  '/institution-leaderboards': ['SKOR Institution Sports Leaders','Metric leaderboards with defined sport, period, participation, verification and coverage rules.'],
  '/trending-athletes': ['Trending Athletes on SKOR','Recent athlete activity driven by verified performance, records, milestones and awards on SKOR Africa.'],
  '/opportunities': ['Athlete Opportunities | SKOR Africa','Discover moderated trials, scholarships and recruitment opportunities matching public sporting profiles.'],
  '/my-skor': ['My SKOR | Personalised Sports Home','Your followed fixtures, results, athletes, records, competitions and stories in one sports feed.'],
  '/sports-search': ['Search SKOR Sports Network','Search canonical Institutions, athletes, competitions, clubs, teams, sports and Newsroom stories.'],
  '/oou': ['OOU Sports | Olabisi Onabanjo University','Official OOU Sports destination for fixtures, results, teams, athletes, competitions, records and verified history. Powered by SKOR Africa.'],
  '/season-review': ['Season Review | SKOR Africa','Review competition seasons, results, records and performance summaries on SKOR Africa.'],
  '/fans': ['SKOR Africa Fan Zone','Join sports predictions, fan activity and competition experiences on SKOR Africa.'],
  '/predict': ['Sports Predictions | SKOR Africa','Make competition predictions and follow prediction leaderboards on SKOR Africa.'],
  '/skor-id': ['SKOR ID | Permanent Sports Identity','Learn how SKOR ID connects athletes, officials and contributors to verified competition records.'],
  '/privacy': ['Privacy Policy | SKOR Africa','Read the SKOR Africa privacy policy and how platform data is handled.'],
  '/terms': ['Terms and Conditions | SKOR Africa','Read the terms and conditions for using SKOR Africa.'],
  '/copyright': ['Copyright Policy | SKOR Africa','Read SKOR Africa copyright and media-use policies.'],
  '/community-guidelines': ['Community Guidelines | SKOR Africa','Read the participation and community standards for SKOR Africa.'],
  '/gatig': ['GATIG on SKOR Africa | Gateway Tertiary Institutions Games','Follow GATIG sports, athletes, schedules, results, medal tables and Games data powered by SKOR Africa.'],
  '/nuga28': ['28th NUGA Games Digital Infrastructure Prototype | SKOR Africa','A SKOR Africa prototype demonstrating permanent athlete records, multi-sport results, Games operations, media and reporting for NUGA UNICAL 2026.'],
  '/eko2026': ['EKO 2026 Digital Games Prototype | SKOR Africa','A white-label SKOR Africa prototype for EKO 2026 covering athletes, sports, schedules, results, medal tables, media and Games operations.'],
  '/npfl': ['NPFL Digital League Data Prototype | SKOR Africa','A SKOR Africa partnership prototype for Nigeria Premier Football League data, club records, fixtures, live results, player identity, media and league analytics.'],
  '/slplu': ['Sierra Leone Premier League Updates x SKOR Africa','A proposed data and media partnership connecting Sierra Leone football reporting with structured fixtures, results, player records, media and analytics from SKOR Africa.'],
};

const noindexPrefixes = [
  '/dashboard','/ads/','/admin','/partner-growth','/partner-activation','/data-distribution','/platform-control','/embed/','/partner-demo/','/competition-operations','/media-command','/production-security','/gatig-command','/profile','/wallet','/earnings','/analytics','/reports','/settings','/tournament-dashboard','/create/','/manage','/organizer-','/sponsor-command','/referee-dashboard','/scout-dashboard','/lineup-dashboard','/contributor-studio','/login','/register','/forgot-password','/reset-password','/select-role','/claim','/check-in','/squad','/match/manage','/match/create','/npfl/pitch','/slplu/pitch','/nuga28/pitch','/nuga28/presentation','/nuga28/pilot','/nuga28/meeting','/nuga28/command','/eko2026/pitch','/eko2026/presentation','/eko2026/command'
];

export function routeMeta(pathname='/', origin=SITE_URL) {
  const clean = canonicalPath(pathname);
  const institutionLegacy = clean === '/institutions/olabisi-onabanjo-university' || clean.startsWith('/institutions/olabisi-onabanjo-university/');
  const canonicalClean = institutionLegacy ? clean.replace('/institutions/olabisi-onabanjo-university','/oou') : clean;
  const oouSection = canonicalClean.startsWith('/oou/') ? canonicalClean.split('/')[2].replaceAll('-',' ') : null;
  const matched = exact[canonicalClean] || (oouSection ? [`OOU ${oouSection} | OOU Sports`,`Official OOU Sports ${oouSection} destination. Powered by SKOR Africa.`] : null) || exact[Object.keys(exact).find(k => k !== '/' && canonicalClean.startsWith(`${k}/`))];
  const isPrivate = noindexPrefixes.some(p => clean.startsWith(p));
  return {
    ...DEFAULT_SEO,
    title: matched?.[0] || DEFAULT_SEO.title,
    description: matched?.[1] || DEFAULT_SEO.description,
    canonical: canonicalUrl(canonicalClean),
    robots: isPrivate ? 'noindex,nofollow,noarchive' : DEFAULT_SEO.robots,
  };
}

export const PUBLIC_SITEMAP_ROUTES = [
  '/', '/app', '/oou', '/oou/sports', '/oou/schedule', '/oou/results', '/oou/teams', '/oou/athletes', '/oou/competitions', '/oou/news', '/oou/faculties', '/oou/departments', '/oou/records', '/oou/medals', '/oou/honours', '/oou/leaderboards', '/oou/history', '/oou/representing', '/oou/external-competitions', '/oou/gatig', '/institutions', '/institution-compare', '/sports-schedule', '/live', '/results', '/athletes', '/institution-rankings', '/institution-leaderboards', '/trending-athletes', '/opportunities', '/sports-search', '/discover', '/competitions', '/search', '/news', '/media', '/players', '/clubs', '/match-centre', '/rankings', '/compare', '/predict', '/fan-zone', '/partnerships', '/referees', '/coaches', '/records', '/records/motm', '/sport-history', '/season-review', '/hall-of-fame', '/scout', '/pricing', '/plans', '/about', '/contact', '/help', '/privacy', '/terms', '/cookies', '/copyright', '/community-guidelines', '/gatig', '/nuga28', '/eko2026', '/npfl', '/slplu'
];
