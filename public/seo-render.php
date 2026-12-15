<?php
declare(strict_types=1);

header('Content-Type: text/html; charset=UTF-8');
// This response is selected by User-Agent in .htaccess. Never let a shared CDN
// reuse crawler HTML for a normal browser request to the same public URL.
header('Cache-Control: private, no-store, no-cache, must-revalidate, max-age=0');
header('Pragma: no-cache');
header('Expires: 0');
header('Vary: User-Agent');

$path = isset($_GET['path']) ? (string) $_GET['path'] : '/';
if ($path === '' || $path[0] !== '/') $path = '/' . $path;
$path = parse_url($path, PHP_URL_PATH) ?: '/';
$staticPaths = ['/', '/demo', '/case-studies', '/widgets', '/developers', '/pricing', '/discover', '/competitions', '/news', '/news/magazine', '/news/archive', '/news/reports', '/news/how-skor-ratings-work', '/media', '/players', '/clubs', '/trials', '/match-centre', '/rankings', '/compare', '/predict', '/fan-zone', '/partnerships', '/referees', '/coaches', '/records', '/hall-of-fame', '/scout', '/how-it-works', '/about', '/contact', '/help', '/privacy', '/terms', '/copyright', '/community-guidelines', '/gatig', '/nuga28', '/eko2026', '/npfl', '/slplu'];
$fallback = [
  'title' => 'SKOR Africa | African Sports Competition Data',
  'description' => 'Follow African competitions, clubs, players, fixtures, results and sports stories on SKOR Africa.',
  'image' => 'https://skor.africa/icon-512.png',
  'url' => 'https://skor.africa' . ($path === '/' ? '/' : $path),
  'type' => 'website',
  'image_alt' => 'SKOR Africa',
  'entity_type' => 'page',
];

$endpoint = 'https://cqnvtzzenifzeojeotcx.supabase.co/functions/v1/social-preview-v1';
$queryArgs = $_GET; unset($queryArgs['path']);
// Pages addressed by query (/player?id=…, /match-event?id=…) need the query to find their record and canonical address.
$payload = json_encode(['path' => $path, 'query' => http_build_query($queryArgs)], JSON_UNESCAPED_SLASHES);
$response = false;
if (function_exists('curl_init')) {
  $handle = curl_init($endpoint);
  curl_setopt_array($handle, [CURLOPT_POST => true, CURLOPT_POSTFIELDS => $payload, CURLOPT_RETURNTRANSFER => true, CURLOPT_CONNECTTIMEOUT => 3, CURLOPT_TIMEOUT => 7, CURLOPT_HTTPHEADER => ['Content-Type: application/json']]);
  $response = curl_exec($handle);
  curl_close($handle);
} elseif (ini_get('allow_url_fopen')) {
  $context = stream_context_create(['http' => ['method' => 'POST', 'timeout' => 7, 'header' => "Content-Type: application/json\r\n", 'content' => $payload]]);
  $response = @file_get_contents($endpoint, false, $context);
}
$decoded = $response ? json_decode($response, true) : null;
$meta = is_array($decoded) && !empty($decoded['success']) && is_array($decoded['data']) ? array_merge($fallback, $decoded['data']) : $fallback;
require_once __DIR__.'/waug-public-data.php';
$waugMeta = waug_public_meta($path);
if ($waugMeta !== null) $meta = array_merge($fallback, $waugMeta);
// Showcase pages: demo centre, case studies, widgets, developers.
$showcaseMeta = [
  '/demo' => ['See SKOR in action | Sample box scores and reports for every sport', 'Open a sample FIBA basketball box score, volleyball and tennis match stats, a table tennis team tie and athletics results, produced by the SKOR Africa scoring engines.'],
  '/demo/basketball' => ['Basketball sample box score | SKOR Africa demo', 'A full FIBA box score from the SKOR basketball stat console: shooting splits, rebounds, assists, plus-minus, efficiency, score by quarter and team stats.'],
  '/demo/volleyball' => ['Volleyball sample match stats | SKOR Africa demo', 'Rally-by-rally volleyball scoring with rotations and FIVB player stats: attack, block, serve and reception, set durations and runs.'],
  '/demo/tennis' => ['Tennis sample match stats | SKOR Africa demo', 'Point-by-point tennis scoring with first and second serve stats, aces, double faults, break points won and saved, and tie-breaks.'],
  '/demo/table-tennis' => ['Table tennis team tie sample | SKOR Africa demo', 'A table tennis team tie of singles and doubles rubbers, first to three, with each player\'s record across the tie.'],
  '/demo/athletics' => ['Athletics sample results | SKOR Africa demo', 'Track and field results with lanes, wind, reaction times, countback on field events, meet records and DQ and NM codes.'],
  '/case-studies' => ['Case studies | Competitions run on SKOR Africa', 'How university Games, campus tournaments and community leagues run on SKOR Africa: registration, live scoring, results, medal tables and player records, with real numbers.'],
  '/widgets' => ['Free sports widgets for your website | SKOR Africa', 'Add live scores, results, fixtures, leaders and tables for football, basketball, volleyball, tennis, athletics and more to any website with one line of code.'],
  '/ballers' => ['SKOR Ballers | Your weekly football, recorded', 'Pick teams, record every goal and crown the King of the Pitch. Free for every Sunday crew, with verified Ballers Stars and Ballers Elite levels for celebrity and elite games.'],
  '/ambassadors' => ['SKOR Ambassadors | Most shared players, clubs and competitions', 'The players, clubs and competitions whose SKOR cards were seen and shared most this month.'],
  '/developers' => ['SKOR Africa for developers | Sports data API and embeds', 'Read live scores, results, leaders, records and player stats from SKOR Africa, or embed widgets on any site.'],
];
// Shared social cards (/card/{uuid}): the link preview is the card image itself.
$cardMeta = null;
if (preg_match('#^/card/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$#i', $path, $cm)) {
  $cardKey = 'sb_publishable_L-bP2QP1aGs0faAZAtpwyg_fpoi080X';
  $cardUrl = 'https://cqnvtzzenifzeojeotcx.supabase.co/rest/v1/share_cards?select=title,caption,image_url&id=eq.' . strtolower($cm[1]);
  $cardHeaders = ['apikey: ' . $cardKey, 'Authorization: Bearer ' . $cardKey, 'Accept: application/json'];
  $cardRaw = false;
  if (function_exists('curl_init')) { $ch = curl_init($cardUrl); curl_setopt_array($ch, [CURLOPT_RETURNTRANSFER => true, CURLOPT_CONNECTTIMEOUT => 3, CURLOPT_TIMEOUT => 6, CURLOPT_HTTPHEADER => $cardHeaders]); $cardRaw = curl_exec($ch); curl_close($ch); }
  elseif (ini_get('allow_url_fopen')) { $cardRaw = @file_get_contents($cardUrl, false, stream_context_create(['http' => ['timeout' => 6, 'header' => implode("\r\n", $cardHeaders) . "\r\n"]])); }
  $cardRows = $cardRaw ? json_decode($cardRaw, true) : null;
  if (is_array($cardRows) && !empty($cardRows[0]['image_url'])) {
    $cardMeta = $cardRows[0];
    $meta = array_merge($fallback, ['title' => $cardMeta['title'] . ' | SKOR Africa', 'description' => mb_substr((string) ($cardMeta['caption'] ?: 'Live scores, player stats and records on SKOR Africa.'), 0, 300),
      'image' => $cardMeta['image_url'], 'image_alt' => $cardMeta['title'], 'url' => 'https://skor.africa' . $path, 'type' => 'article']);
    $staticPaths[] = $path;
  }
}
if (isset($showcaseMeta[$path])) { $meta = array_merge($fallback, ['title' => $showcaseMeta[$path][0], 'description' => $showcaseMeta[$path][1], 'url' => 'https://skor.africa'.$path]); if (!in_array($path, $staticPaths, true)) $staticPaths[] = $path; }
$canonicalPath = parse_url((string) ($meta['url'] ?? ''), PHP_URL_PATH) ?: $path;
if ($canonicalPath !== $path && (($meta['entity_type'] ?? 'page') !== 'page')) {
  header('Location: ' . $canonicalPath, true, 301);
  exit;
}
// Sport engine pages (/sports, /sports/{slug}) from public/sport-engines.json (generated at build).
$sportData = null; $sportPage = null;
if ($path === '/sports' || strpos($path, '/sports/') === 0) {
  $raw = @file_get_contents(__DIR__ . '/sport-engines.json');
  $sportData = $raw ? json_decode($raw, true) : null;
  if (is_array($sportData)) {
    if ($path === '/sports') { $staticPaths[] = '/sports'; }
    else { foreach ($sportData['engines'] as $eng) { if ('/sports/' . $eng['slug'] === $path) { $sportPage = $eng; $staticPaths[] = $path; } } }
  }
}
if ($sportPage !== null) {
  $meta = array_merge($fallback, ['title' => $sportPage['name'] . ' on SKOR Africa | Live scores, stats and competition management', 'description' => mb_substr($sportPage['tagline'] . ' ' . $sportPage['summary'][0], 0, 300), 'url' => 'https://skor.africa' . $path]);
} elseif ($path === '/sports' && is_array($sportData)) {
  $meta = array_merge($fallback, ['title' => 'Sports on SKOR Africa | Football, Basketball, Volleyball, Tennis, Athletics and more', 'description' => 'SKOR Africa runs competitions in football, basketball, 3x3, volleyball, beach volleyball, tennis, table tennis, badminton, squash, athletics and scrabble, with live consoles, official box scores, player statistics and rankings.', 'url' => 'https://skor.africa/sports']);
}
// Editorial standards (/editorial-policy) from public/editorial-policy.json (generated at build), team from newsroom_authors.
$editorial = null; $editorialTeam = [];
if ($path === '/editorial-policy') {
  $raw = @file_get_contents(__DIR__ . '/editorial-policy.json');
  $editorial = $raw ? json_decode($raw, true) : null;
  if (is_array($editorial)) {
    $staticPaths[] = $path;
    $meta = array_merge($fallback, ['title' => 'Editorial Standards and Corrections | SKOR Africa Newsroom', 'description' => 'Who publishes the SKOR Africa Newsroom, how match reports and stories are made and checked, our independence rules and how to request a correction.', 'url' => 'https://skor.africa/editorial-policy']);
    $teamUrl = 'https://cqnvtzzenifzeojeotcx.supabase.co/rest/v1/newsroom_authors?select=slug,display_name,bio,is_house&is_active=eq.true&order=is_house.desc';
    $teamRaw = false;
    if (function_exists('curl_init')) {
      $h = curl_init($teamUrl);
      curl_setopt_array($h, [CURLOPT_RETURNTRANSFER => true, CURLOPT_CONNECTTIMEOUT => 3, CURLOPT_TIMEOUT => 6, CURLOPT_HTTPHEADER => ['apikey: sb_publishable_L-bP2QP1aGs0faAZAtpwyg_fpoi080X']]);
      $teamRaw = curl_exec($h); curl_close($h);
    }
    $decodedTeam = $teamRaw ? json_decode($teamRaw, true) : null;
    if (is_array($decodedTeam)) $editorialTeam = $decodedTeam;
  } else { $editorial = null; }
}
// Write for SKOR and Campus Reps (public/recruitment.json, generated at build from src/data/recruitment.js).
$recruit = null;
if ($path === '/write-for-skor' || $path === '/campus-reps') {
  $raw = @file_get_contents(__DIR__ . '/recruitment.json');
  $all = $raw ? json_decode($raw, true) : null;
  if (is_array($all) && isset($all[$path])) {
    $recruit = $all[$path];
    $staticPaths[] = $path;
    $meta = array_merge($fallback, ['title' => $recruit['metaTitle'], 'description' => $recruit['description'], 'url' => 'https://skor.africa' . $path]);
  }
}
// Reports library (/reports, /reports/{slug}): published PDF reports from report_documents.
$reportsList = null; $reportDoc = null;
if ($path === '/reports' || preg_match('#^/reports/([a-z0-9-]{1,120})$#', $path, $rm)) {
  $rKey = 'sb_publishable_L-bP2QP1aGs0faAZAtpwyg_fpoi080X';
  $rSel = 'select=slug,title,summary,report_type,season_label,page_count,published_at,file_path,cover_path,competition:competitions(name,slug)&status=eq.published';
  $rUrl = 'https://cqnvtzzenifzeojeotcx.supabase.co/rest/v1/report_documents?' . $rSel . (isset($rm[1]) ? '&slug=eq.' . $rm[1] . '&limit=1' : '&order=published_at.desc&limit=100');
  $rHeaders = ['apikey: ' . $rKey, 'Authorization: Bearer ' . $rKey, 'Accept: application/json'];
  $rRaw = false;
  if (function_exists('curl_init')) { $ch = curl_init($rUrl); curl_setopt_array($ch, [CURLOPT_RETURNTRANSFER => true, CURLOPT_CONNECTTIMEOUT => 3, CURLOPT_TIMEOUT => 6, CURLOPT_HTTPHEADER => $rHeaders]); $rRaw = curl_exec($ch); curl_close($ch); }
  elseif (ini_get('allow_url_fopen')) { $rRaw = @file_get_contents($rUrl, false, stream_context_create(['http' => ['timeout' => 6, 'header' => implode("\r\n", $rHeaders) . "\r\n"]])); }
  $rRows = $rRaw ? json_decode($rRaw, true) : null;
  $rStore = 'https://cqnvtzzenifzeojeotcx.supabase.co/storage/v1/object/public/competition-reports/';
  if ($path === '/reports' && is_array($rRows)) {
    $reportsList = $rRows; $staticPaths[] = $path;
    $meta = array_merge($fallback, ['title' => 'SKOR Reports | Official competition reports to read and download', 'description' => 'Technical reports, season reviews, awards and statistics reports published by competition organisers on SKOR Africa. Read every report online and download the PDF.', 'url' => 'https://skor.africa/reports']);
  } elseif (is_array($rRows) && !empty($rRows[0])) {
    $reportDoc = $rRows[0]; $staticPaths[] = $path;
    $cName = $reportDoc['competition']['name'] ?? '';
    $meta = array_merge($fallback, ['title' => $reportDoc['title'] . ($cName ? ' | ' . $cName : '') . ' | SKOR Reports', 'description' => mb_substr((string) ($reportDoc['summary'] ?: ($reportDoc['title'] . ', published by ' . ($cName ?: 'the organisers') . ' on SKOR Africa. Read it online or download the PDF.')), 0, 300),
      'image' => !empty($reportDoc['cover_path']) ? $rStore . $reportDoc['cover_path'] : $fallback['image'], 'image_alt' => $reportDoc['title'], 'url' => 'https://skor.africa' . $path, 'type' => 'article']);
  }
}
$isStatic = in_array($path, $staticPaths, true);
$isResolved = $waugMeta !== null ? $waugMeta['waug_resolved'] : ($isStatic || (($meta['entity_type'] ?? 'page') !== 'page'));

// Full page content (tables, results, scorers, lineups, stats, article text) so crawlers that do not run
// JavaScript, including the AdSense crawler, read the same facts fans see. Read-only publishable key.
function skor_seo_content(string $path): ?array {
  $endpoint = 'https://cqnvtzzenifzeojeotcx.supabase.co/rest/v1/rpc/seo_page_content';
  $key = 'sb_publishable_L-bP2QP1aGs0faAZAtpwyg_fpoi080X';
  $body = json_encode(['p_path' => $path], JSON_UNESCAPED_SLASHES);
  $headers = ['Content-Type: application/json', 'apikey: ' . $key, 'Authorization: Bearer ' . $key];
  $response = false;
  if (function_exists('curl_init')) {
    $h = curl_init($endpoint);
    curl_setopt_array($h, [CURLOPT_POST => true, CURLOPT_POSTFIELDS => $body, CURLOPT_RETURNTRANSFER => true, CURLOPT_CONNECTTIMEOUT => 3, CURLOPT_TIMEOUT => 8, CURLOPT_HTTPHEADER => $headers]);
    $response = curl_exec($h); curl_close($h);
  } elseif (ini_get('allow_url_fopen')) {
    $ctx = stream_context_create(['http' => ['method' => 'POST', 'timeout' => 8, 'header' => implode("\r\n", $headers) . "\r\n", 'content' => $body]]);
    $response = @file_get_contents($endpoint, false, $ctx);
  }
  $data = $response ? json_decode($response, true) : null;
  return is_array($data) ? $data : null;
}
$content = ($waugMeta === null && $cardMeta === null) ? skor_seo_content($path) : null;
$indexable = $isResolved && $cardMeta === null; // cards are for sharing, not for search results
if (is_array($content)) {
  if (($content['found'] ?? null) === false && !$isStatic) { $isResolved = false; $indexable = false; }
  elseif (($content['found'] ?? null) === true) {
    $isResolved = true;
    $indexable = ($content['indexable'] ?? true) !== false;
    if (!empty($content['title'])) $meta['title'] = $content['title'] . ' | SKOR Africa';
    if (!empty($content['intro']) && empty($content['article'])) $meta['description'] = mb_substr((string) $content['intro'], 0, 300);
  }
}
// Player page tabs (/athlete/<slug>/matches …) repeat the main profile: the main page is the one in search.
if (preg_match('#^/athlete/[^/]+/(matches|career|stats|honours|media|news)$#', $path)) $indexable = false;
// Demonstration and prototype pages (sample data) stay out of search results.
if (preg_match('#^/(demo|eko2026|nuga28)(/|$)#', $path)) $indexable = false;
if (!$isResolved) {
  http_response_code(404);
  header('X-Robots-Tag: noindex, nofollow');
} elseif (!$indexable) {
  // Real page, nothing on it yet (no matches, no stats): keep it out of search until it has content.
  header('X-Robots-Tag: noindex, follow');
} else {
  header('X-Robots-Tag: index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1');
}

$staticCopy = [
  '/ballers' => ['SKOR Ballers is for the football you play every week: Sunday crews, office five-a-side, estate and campus games, celebrity and charity matches, and elite executive groups. Create a group, share the link, mark who is playing, pick fresh or permanent teams, and record goals, assists and saves in short back-to-back games.', 'SKOR calculates daily, monthly and all-time rankings and awards: King of the Pitch, Golden Boot, Playmaker, Golden Glove, MVP, Winning Machine, Best Defence, Team of the Day and Longest Streak. Ballers is free; Ballers Stars and Ballers Elite are verified levels for celebrity and elite groups.'],
  '/demo' => ['The SKOR demo centre shows a finished game in each sport, built with the same scoring engines that run live competitions: a FIBA basketball box score, volleyball and tennis match statistics, a table tennis team tie and athletics results with records.', 'Teams and players in the demo are made up. Every number is produced by the real stat console code, so organisers can see exactly what their competition will publish.'],
  '/case-studies' => ['Competitions that run on SKOR Africa include the West African University Games 2026 (675 events across 15 sports, 580 athletes, 30 institutions), GATIG 2026 (148 events, 10 sports), the 1xCup (205 matches, 158 teams, 2,480 players), the TASFUED Fresher\'s Cup and the Ijebu Premier League.', 'Each used SKOR for registration, fixtures, live scoring, results, tables or medal tables, and player records.'],
  '/widgets' => ['Free SKOR widgets put live scores, latest results, upcoming fixtures, leaders and league tables on any website. Choose a sport and a view, copy one line of iframe code, and the widget updates on its own.'],
  '/developers' => ['Developers, media and federations can read public SKOR data: sports summaries, live games, results, leaders, records, player stats in every sport, basketball play-by-play and rally logs for set sports. Partners can request higher volumes and their own access.'],
  '/' => ['SKOR Africa is the home of African sport online. We publish live scores, league tables, player statistics and verified match records from competitions across the continent, from university championships and campus leagues to community tournaments and national leagues.', 'Every result on SKOR comes from the competition itself. Organisers register clubs and players, publish fixtures, approve match-day lineups and record each match live on the SKOR Match Desk. When the final whistle goes, the table, top scorers, player records and awards update automatically, so fans, scouts and the media read the same official numbers.', 'Fans follow their competitions, clubs and players, predict scores, vote for Team of the Week and Fan Man of the Match, and get kick-off, goal and full-time alerts on Telegram. Brands partner with SKOR to present those moments, appear on the images fans share and receive verified reporting on reach.'],
  '/about' => ['The SKOR Africa Newsroom publishes match reports, results, player stories, transfers and features from the competitions on SKOR and the grassroots game around them. Reports are built from the official match record; stories by our reporters carry their name and profile. How stories are made and corrected is set out at skor.africa/editorial-policy.', 'SKOR Africa is a multi-sport competition and sports data platform built for Africa. Organisers run football, basketball, 3x3 basketball, volleyball, beach volleyball, tennis, table tennis, badminton, squash, athletics and scrabble competitions on it, each with its own engine: the real rules, a live scoring console, official reports, player statistics and rankings.', 'Clubs, schools and individual athletes register online and every approved player gets a profile and a verified player pass. Fans follow live scores, box scores, tables and stories; sponsors reach them on the match pages.', 'Our goal is simple: every match and every race played in Africa, at every level, should have an official, lasting record that follows the player for the rest of their career.'],
  '/how-it-works' => ['1. The organiser creates the competition and opens registration. Clubs register and submit their squads, and the organiser approves each player. Every approved player gets a profile and a verified player pass.', '2. Fixtures are published. Before each match, both teams submit their match-day lineup, which the organiser approves and which locks at kick-off.', '3. The match is recorded live on the SKOR Match Desk: goals, cards and substitutions as they happen. At full time the result is confirmed, and the table, player statistics, top scorers and awards update straight away.', '4. Fans follow along on the competition page and on Telegram, make predictions and vote for their players of the week.'],
  '/partnerships' => ['SKOR partners with brands that want to be part of African sport where fans actually follow it. Partners can present fan features such as Team of the Week, Fan Man of the Match, Predict and season awards for a competition, appear on the result, table and prediction images fans share on WhatsApp, Instagram and X, and receive impression and click reporting for every placement.', 'All placements run next to organiser-approved squads and officially confirmed results. To discuss a partnership, contact the SKOR team through the contact page.'],
  '/competitions' => ['Browse the competitions published on SKOR Africa. Each competition page shows the current table, results, upcoming fixtures, top scorers and the full list of teams, updated from the official match records.'],
  '/match-centre' => ['The SKOR Match Centre lists live matches, today\'s fixtures and the latest results from every competition on the platform. Open a match for the score, goalscorers, cards and both lineups.'],
  '/predict' => ['SKOR Predict lets fans call the score before kick-off, add side picks such as both teams to score, and climb competition and private-league leaderboards. Points are awarded from the official result. It is free to play and uses points only; there is no money involved.'],
  '/contact' => ['Newsroom story tips and corrections: email skorafrica.app@gmail.com with the story link, or use the Report an Error page. Our editorial standards are at skor.africa/editorial-policy.', 'Contact SKOR Africa for competition onboarding, partnerships, media enquiries or support. Organisers can request a demo of the competition tools, and brands can ask about presenting fan features and match-day placements.'],
  '/help' => ['Help for organisers, clubs, players and fans: registering a club, submitting a squad, approving players, preparing a match-day lineup, recording a match on the Match Desk, following competitions and setting up Telegram alerts.'],
];

function e($value): string { return htmlspecialchars((string) $value, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8'); }
$entity = (string) ($meta['entity_type'] ?? 'page');
$schemaTypes = ['player' => 'Person', 'club' => 'SportsTeam', 'match' => 'SportsEvent', 'article' => 'NewsArticle', 'competition' => 'SportsEvent', 'tournament' => 'SportsEvent', 'athlete' => 'Person', 'institution' => 'CollegeOrUniversity', 'games_event' => 'SportsEvent'];
$schemaType = $schemaTypes[$entity] ?? 'WebPage';
$schema = ['@context' => 'https://schema.org', '@type' => $schemaType, 'name' => $meta['title'], 'description' => $meta['description'], 'url' => $meta['url'], 'image' => [$meta['image']]];
$publisher = ['@type' => 'Organization', 'name' => 'SKOR Africa', 'url' => 'https://skor.africa', 'sameAs' => ['https://www.instagram.com/skor.africa', 'https://www.facebook.com/skor.africa', 'https://x.com/skorafrica', 'https://www.youtube.com/@SKOR.africa', 'https://www.linkedin.com/company/145270542/'], 'email' => 'hello@skor.africa', 'contactPoint' => ['@type' => 'ContactPoint', 'contactType' => 'customer support', 'email' => 'hello@skor.africa', 'url' => 'https://skor.africa/contact'], 'logo' => ['@type' => 'ImageObject', 'url' => 'https://skor.africa/icon-512.png', 'width' => 512, 'height' => 512]];
$news = (is_array($content) && is_array($content['news'] ?? null)) ? $content['news'] : null;
if ($entity === 'article' && $news !== null) {
  // Full NewsArticle markup so stories qualify for Top Stories and article rich results.
  $section = (string) ($news['section'] ?? 'News');
  $sectionSlug = trim(preg_replace('/[^a-z0-9]+/', '-', str_replace('&', 'and', strtolower($section))), '-');
  $authorSlug = (string) ($news['author_slug'] ?? 'skor-africa-newsroom');
  $author = !empty($news['is_house'])
    ? ['@type' => 'Organization', 'name' => (string) ($news['author'] ?? 'SKOR Africa Newsroom'), 'url' => 'https://skor.africa/news/author/' . rawurlencode($authorSlug)]
    : ['@type' => 'Person', 'name' => (string) ($news['author'] ?? ''), 'url' => 'https://skor.africa/news/author/' . rawurlencode($authorSlug)];
  $articleImage = !empty($news['image']) && strpos((string) $news['image'], 'https://') === 0 ? (string) $news['image'] : $meta['image'];
  $headline = (string) ($content['title'] ?? $meta['title']);
  $article = ['@type' => !empty($news['live']) ? 'LiveBlogPosting' : 'NewsArticle', 'headline' => mb_substr($headline, 0, 110), 'description' => $meta['description'],
    'image' => [$articleImage], 'datePublished' => $news['published_at'] ?? null, 'dateModified' => $news['updated_at'] ?? ($news['published_at'] ?? null),
    'author' => [$author], 'publisher' => $publisher, 'mainEntityOfPage' => ['@type' => 'WebPage', '@id' => $meta['url']], 'articleSection' => $section,
    'isAccessibleForFree' => true, 'inLanguage' => 'en'];
  if (!empty($news['keywords'])) $article['keywords'] = (string) $news['keywords'];
  $schema = ['@context' => 'https://schema.org', '@graph' => [$article, ['@type' => 'BreadcrumbList', 'itemListElement' => [
    ['@type' => 'ListItem', 'position' => 1, 'name' => 'SKOR News', 'item' => 'https://skor.africa/news'],
    ['@type' => 'ListItem', 'position' => 2, 'name' => $section, 'item' => 'https://skor.africa/news/' . $sectionSlug],
    ['@type' => 'ListItem', 'position' => 3, 'name' => $headline, 'item' => $meta['url']]]]]];
} elseif ((strpos($path, '/news') === 0 || strpos($path, '/newsroom') === 0) && is_array($content) && ($content['found'] ?? false)) {
  $items = [];
  foreach (($content['sections'][0]['links'] ?? []) as $i => $l) $items[] = ['@type' => 'ListItem', 'position' => $i + 1, 'url' => 'https://skor.africa' . ($l['href'] ?? ''), 'name' => (string) ($l['label'] ?? '')];
  $schema = ['@context' => 'https://schema.org', '@type' => 'CollectionPage', 'name' => (string) ($content['title'] ?? $meta['title']), 'description' => $meta['description'], 'url' => $meta['url'], 'publisher' => $publisher, 'mainEntity' => ['@type' => 'ItemList', 'itemListElement' => array_slice($items, 0, 30)]];
}
// Pages whose structured data comes from the database (venues, coaches, player CVs).
if (is_array($content) && ($content['found'] ?? false) && is_array($content['schema'] ?? null)) {
  $schema = array_merge(['@context' => 'https://schema.org', 'name' => $meta['title'], 'description' => $meta['description'], 'url' => $meta['url']], $content['schema']);
  if (($schema['@type'] ?? '') !== 'CollectionPage' && ($schema['@type'] ?? '') !== 'ProfilePage') $schema['mainEntityOfPage'] = $meta['url'];
}
if ($sportPage !== null) {
  $faq = [];
  foreach ($sportPage['faq'] as $qa) $faq[] = ['@type' => 'Question', 'name' => $qa[0], 'acceptedAnswer' => ['@type' => 'Answer', 'text' => $qa[1]]];
  $schema = ['@context' => 'https://schema.org', '@graph' => [
    ['@type' => 'WebPage', 'name' => $sportPage['name'] . ' on SKOR Africa', 'url' => $meta['url'], 'description' => $sportPage['tagline'], 'publisher' => $publisher],
    ['@type' => 'FAQPage', 'mainEntity' => $faq],
    ['@type' => 'BreadcrumbList', 'itemListElement' => [['@type' => 'ListItem', 'position' => 1, 'name' => 'Sports', 'item' => 'https://skor.africa/sports'], ['@type' => 'ListItem', 'position' => 2, 'name' => $sportPage['name'], 'item' => $meta['url']]]]]];
} elseif ($path === '/sports' && is_array($sportData)) {
  $parts = [];
  foreach ($sportData['engines'] as $eng) $parts[] = ['@type' => 'WebPage', 'name' => $eng['name'] . ' on SKOR Africa', 'url' => 'https://skor.africa/sports/' . $eng['slug']];
  $schema = ['@context' => 'https://schema.org', '@type' => 'CollectionPage', 'name' => 'Sports on SKOR Africa', 'url' => 'https://skor.africa/sports', 'hasPart' => $parts, 'publisher' => $publisher];
}
?>
<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title><?= e($meta['title']) ?></title>
  <meta name="description" content="<?= e($meta['description']) ?>">
  <meta name="robots" content="<?= $isResolved ? ($indexable ? 'index,follow,max-image-preview:large,max-snippet:-1,max-video-preview:-1' : 'noindex,follow') : 'noindex,nofollow' ?>">
  <link rel="canonical" href="<?= e($meta['url']) ?>">
  <meta property="og:type" content="<?= e($meta['type']) ?>">
  <meta property="og:site_name" content="SKOR Africa">
  <meta property="og:title" content="<?= e($meta['title']) ?>">
  <meta property="og:description" content="<?= e($meta['description']) ?>">
  <meta property="og:url" content="<?= e($meta['url']) ?>">
  <meta property="og:image" content="<?= e($meta['image']) ?>">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="<?= e($meta['title']) ?>">
  <meta name="twitter:description" content="<?= e($meta['description']) ?>">
  <meta name="twitter:image" content="<?= e($meta['image']) ?>">
  <script type="application/ld+json"><?= json_encode($schema, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_HEX_TAG | JSON_HEX_AMP) ?></script>
<meta name="google-adsense-account" content="ca-pub-9371028335002747">
</head>
<body style="margin:0;background:#080d0a;color:#fff;font-family:Arial,sans-serif">
  <header style="padding:24px 5%;border-bottom:1px solid #253028"><a href="/" style="color:#bffe00;font-weight:800;text-decoration:none">SKOR Africa</a></header>
  <main style="max-width:900px;margin:auto;padding:48px 5%">
    <p style="color:#bffe00;text-transform:uppercase;font-size:12px;letter-spacing:2px"><?= e($entity) ?></p>
    <h1 style="font-size:clamp(36px,7vw,72px);line-height:1;margin:12px 0 20px"><?= e($meta['title']) ?></h1>
    <p style="font-size:20px;line-height:1.7;color:#c4cbc6"><?= e($meta['description']) ?></p>
    <img src="<?= e($meta['source_image'] ?? $meta['image']) ?>" alt="<?= e($meta['image_alt']) ?>" width="1200" height="630" style="display:block;width:100%;height:auto;max-height:630px;object-fit:contain;margin:32px 0;background:#101611;border-radius:20px">
    <?php if ($reportsList !== null): ?>
      <p style="font-size:17px;line-height:1.75;color:#d7ddd9">Official reports from competitions on SKOR Africa: technical reports, season reviews, awards and statistics. Each report opens in the page and can be downloaded as a PDF.</p>
      <?php if (!$reportsList): ?><p style="color:#9aa39d">No reports have been published yet.</p><?php endif; ?>
      <ul style="line-height:1.8;color:#d7ddd9"><?php foreach ($reportsList as $r): ?><li><a style="color:#bffe00" href="/reports/<?= e($r['slug']) ?>"><?= e($r['title']) ?></a><?= !empty($r['competition']['name']) ? ' · ' . e($r['competition']['name']) : '' ?><?= !empty($r['summary']) ? ': ' . e(mb_substr((string) $r['summary'], 0, 220)) : '' ?></li><?php endforeach; ?></ul>
    <?php elseif ($reportDoc !== null): ?>
      <p style="font-size:14px;color:#9aa39d"><?= e(implode(' · ', array_filter([$reportDoc['competition']['name'] ?? '', $reportDoc['season_label'] ?? '', !empty($reportDoc['page_count']) ? $reportDoc['page_count'] . ' pages' : '', !empty($reportDoc['published_at']) ? 'Published ' . date('j F Y', strtotime($reportDoc['published_at'])) : '']))) ?></p>
      <?php if (!empty($reportDoc['summary'])): ?><div style="font-size:17px;line-height:1.8;color:#d7ddd9;white-space:pre-line"><?= e($reportDoc['summary']) ?></div><?php endif; ?>
      <p><a style="color:#bffe00" href="<?= e($rStore . $reportDoc['file_path']) ?>">Read the full report (PDF)</a><?php if (!empty($reportDoc['competition']['slug'])): ?> · <a style="color:#bffe00" href="/competition/<?= e($reportDoc['competition']['slug']) ?>"><?= e($reportDoc['competition']['name']) ?></a><?php endif; ?> · <a style="color:#bffe00" href="/reports">All reports</a></p>
    <?php elseif ($sportPage !== null): ?>
      <?php foreach ($sportPage['summary'] as $para): ?><p style="font-size:17px;line-height:1.75;color:#d7ddd9"><?= e($para) ?></p><?php endforeach; ?>
      <?php foreach (['console' => 'Live console', 'stats' => 'Statistics recorded', 'reports' => 'Official reports', 'formats' => 'Formats'] as $k => $h): if (empty($sportPage[$k])) continue; ?>
        <section style="margin:32px 0"><h2 style="font-size:24px;margin:0 0 10px"><?= e($sportPage['name'] . ': ' . strtolower($h)) ?></h2><ul style="line-height:1.9;color:#d7ddd9"><?php foreach ($sportPage[$k] as $item): ?><li><?= e($item) ?></li><?php endforeach; ?></ul></section>
      <?php endforeach; ?>
      <section style="margin:32px 0"><h2 style="font-size:24px;margin:0 0 10px">Questions about <?= e($sportPage['name']) ?> on SKOR</h2><?php foreach ($sportPage['faq'] as $qa): ?><h3 style="font-size:18px;margin:18px 0 6px"><?= e($qa[0]) ?></h3><p style="line-height:1.7;color:#d7ddd9"><?= e($qa[1]) ?></p><?php endforeach; ?></section>
      <p><a style="color:#bffe00" href="/create/competition">Run a <?= e(strtolower($sportPage['name'])) ?> competition on SKOR</a> · <a style="color:#bffe00" href="/sports">All sports</a></p>
    <?php elseif ($path === '/sports' && is_array($sportData)): ?>
      <p style="font-size:17px;line-height:1.75;color:#d7ddd9">Each sport on SKOR Africa has its own engine: the real rules, a live scoring console, official reports, player statistics and rankings.</p>
      <ul style="line-height:2"><?php foreach ($sportData['engines'] as $eng): ?><li><a style="color:#bffe00" href="/sports/<?= e($eng['slug']) ?>"><?= e($eng['name']) ?></a>: <?= e($eng['tagline']) ?></li><?php endforeach; ?></ul>
      <h2 style="font-size:24px">What every sport gets</h2><ul style="line-height:1.9;color:#d7ddd9"><?php foreach ($sportData['features'] as $f): ?><li><b><?= e($f[0]) ?>:</b> <?= e($f[1]) ?></li><?php endforeach; ?></ul>
    <?php elseif ($recruit !== null): ?>
      <p style="font-size:17px;line-height:1.75;color:#d7ddd9"><?= e($recruit['intro']) ?></p>
      <?php foreach ($recruit['sections'] as $sec): ?>
        <section style="margin:32px 0"><h2 style="font-size:24px;margin:0 0 10px"><?= e($sec['heading']) ?></h2>
          <?php foreach (($sec['paragraphs'] ?? []) as $para): ?><p style="font-size:16px;line-height:1.7;color:#d7ddd9"><?= e($para) ?></p><?php endforeach; ?>
          <?php if (!empty($sec['list'])): ?><ul style="line-height:1.8;color:#d7ddd9"><?php foreach ($sec['list'] as $item): ?><li><?= e($item) ?></li><?php endforeach; ?></ul><?php endif; ?>
        </section>
      <?php endforeach; ?>
      <p><a style="color:#bffe00" href="<?= e($path) ?>#apply">Apply now</a> · <a style="color:#bffe00" href="/editorial-policy">Editorial standards</a></p>
    <?php elseif ($editorial !== null): ?>
      <p style="font-size:17px;line-height:1.75;color:#d7ddd9"><?= e($editorial['intro']) ?></p>
      <p style="font-size:13px;color:#9aa39d">Last updated: <?= e($editorial['updated']) ?></p>
      <?php foreach ($editorial['sections'] as $sec): ?>
        <section id="<?= e($sec['id']) ?>" style="margin:32px 0"><h2 style="font-size:24px;margin:0 0 10px"><?= e($sec['heading']) ?></h2>
          <?php foreach (($sec['paragraphs'] ?? []) as $para): ?><p style="font-size:16px;line-height:1.7;color:#d7ddd9"><?= e($para) ?></p><?php endforeach; ?>
          <?php if (!empty($sec['list'])): ?><ul style="line-height:1.8;color:#d7ddd9"><?php foreach ($sec['list'] as $item): ?><li><?= e($item) ?></li><?php endforeach; ?></ul><?php endif; ?>
          <?php if ($sec['id'] === 'corrections'): ?><p><a style="color:#bffe00" href="/report-error">Report an error</a> · <a style="color:#bffe00" href="/contact">Contact form</a> · <a style="color:#bffe00" href="mailto:<?= e($editorial['email']) ?>"><?= e($editorial['email']) ?></a></p><?php endif; ?>
        </section>
      <?php endforeach; ?>
      <?php if ($editorialTeam): ?><section id="team" style="margin:32px 0"><h2 style="font-size:24px;margin:0 0 10px">Newsroom team</h2><ul style="line-height:1.8;color:#d7ddd9"><?php foreach ($editorialTeam as $a): ?><li><a style="color:#fff" href="/news/author/<?= e(rawurlencode((string) ($a['slug'] ?? ''))) ?>"><?= e($a['display_name'] ?? '') ?></a>: <?= e(!empty($a['is_house']) ? 'Match reports and data stories built from official match records.' : (($a['bio'] ?? '') ?: 'Reporter, SKOR Africa Newsroom')) ?></li><?php endforeach; ?></ul></section><?php endif; ?>
    <?php endif; ?>
    <?php foreach (($staticCopy[$path] ?? []) as $para): ?><p style="font-size:17px;line-height:1.75;color:#d7ddd9"><?= e($para) ?></p><?php endforeach; ?>
    <?php if (is_array($content) && ($content['found'] ?? false)): ?>
      <?php if (!empty($content['intro']) && !empty($content['article'])): ?><p style="color:#9aa39d;font-size:14px"><?= e($content['intro']) ?></p><?php endif; ?>
      <?php if ($news !== null && !empty($news['correction'])): ?><p style="border-left:4px solid #f5c542;padding:8px 14px;color:#f5e0a8;font-size:14px">Correction: <?= e($news['correction']) ?></p><?php endif; ?>
      <?php if (!empty($content['body'])): ?><div style="font-size:17px;line-height:1.8;color:#d7ddd9;white-space:pre-line"><?= e($content['body']) ?></div><?php if (!empty($content['source_url'])): ?><p style="font-size:13px;color:#9aa39d">Source: <a style="color:#bffe00" href="<?= e($content['source_url']) ?>" rel="nofollow noopener"><?= e(parse_url((string) $content['source_url'], PHP_URL_HOST) ?: $content['source_url']) ?></a></p><?php endif; ?><?php endif; ?>
      <?php foreach (($content['sections'] ?? []) as $sec): ?>
        <section style="margin:40px 0">
          <h2 style="font-size:26px;margin:0 0 14px"><?= e($sec['h2'] ?? '') ?></h2>
          <?php foreach (($sec['paragraphs'] ?? []) as $para): ?><p style="font-size:16px;line-height:1.7;color:#d7ddd9"><?= e($para) ?></p><?php endforeach; ?>
          <?php if (!empty($sec['table']['rows'])): $head = $sec['table']['head'] ?? []; ?>
            <div style="overflow-x:auto"><table style="width:100%;border-collapse:collapse;font-size:14px">
              <thead><tr><?php foreach ($head as $h): ?><th scope="col" style="text-align:left;padding:8px;border-bottom:1px solid #2a352d;color:#bffe00"><?= e($h) ?></th><?php endforeach; ?></tr></thead>
              <tbody><?php foreach ($sec['table']['rows'] as $row): $cells = array_slice((array) $row, 0, count($head)); $href = count((array) $row) > count($head) ? (string) end($row) : ''; ?>
                <tr><?php foreach ($cells as $i => $cell): ?><td style="padding:8px;border-bottom:1px solid #1b241e"><?php if ($i === 1 && $href !== '' && $href[0] === '/'): ?><a style="color:#fff" href="<?= e($href) ?>"><?= e($cell) ?></a><?php else: ?><?= e($cell) ?><?php endif; ?></td><?php endforeach; ?></tr>
              <?php endforeach; ?></tbody>
            </table></div>
          <?php endif; ?>
          <?php if (!empty($sec['links'])): ?><ul style="columns:2;gap:24px;padding-left:18px;line-height:1.9"><?php foreach ($sec['links'] as $l): ?><li><?php if (!empty($l['href'])): ?><a style="color:#bffe00" href="<?= e($l['href']) ?>"><?= e($l['label'] ?? '') ?></a><?php else: ?><?= e($l['label'] ?? '') ?><?php endif; ?></li><?php endforeach; ?></ul><?php endif; ?>
        </section>
      <?php endforeach; ?>
    <?php endif; ?>
    <?php if ($waugMeta !== null): ?>
    <nav aria-label="WAUG Games pages" style="display:flex;gap:18px;flex-wrap:wrap">
      <?php foreach ([''=>'Home','schedule'=>'Schedule','results'=>'Results','live'=>'Live','sports'=>'Sports','medals'=>'Medal table','institutions'=>'Institutions','athletes'=>'Athletes','records'=>'Records','news'=>'News'] as $suffix=>$title): ?>
      <a style="color:#bffe00" href="<?= e('/waug2026'.($suffix ? '/'.$suffix : '')) ?>"><?= e($title) ?></a>
      <?php endforeach; ?>
    </nav>
    <?php endif; ?>
    <nav aria-label="SKOR Africa public pages" style="display:flex;gap:18px;flex-wrap:wrap;margin-top:36px">
      <a href="/sports" style="color:#bffe00">Sports</a><a href="/competitions" style="color:#bffe00">Competitions</a><a href="/players" style="color:#bffe00">Players</a><a href="/clubs" style="color:#bffe00">Clubs</a><a href="/coaches" style="color:#bffe00">Coaches</a><a href="/venues" style="color:#bffe00">Venues</a><a href="/compare" style="color:#bffe00">Compare</a><a href="/match-centre" style="color:#bffe00">Match centre</a><a href="/predict" style="color:#bffe00">Predictions</a><a href="/news" style="color:#bffe00">News</a>
    </nav>
  </main>
</body>
</html>
