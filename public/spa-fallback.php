<?php
declare(strict_types=1);
// App fallback for browser requests that match no file. Serves the React app with a real status:
// 200 for a known app route or an institution page (/oou), 404 for anything else, so agents and
// search engines can tell a missing page from a real one. Search and AI crawlers are answered by
// seo-render.php instead, which has its own 404 handling.
// Keep KNOWN in step with the top-level routes in src/App.jsx (tests/unit/spaFallback.test.mjs checks it).
const KNOWN = [
  'about', 'account-security', 'admin', 'ads', 'advanced-features', 'ambassadors', 'analyst', 'analyst-dashboard', 'analytics', 'app', 'association', 'athlete', 
  'athletes', 'athletics', 'auth', 'author', 'awards', 'babcock', 'ballers', 'basketball', 'blog', 'book-demo', 'brand-console', 'campus-reps', 'card', 'cast', 
  'case-studies', 'certificate', 'certificates', 'check-in', 'checkin', 'checkin-poster', 'claim', 'club', 'club-analysis', 'club-embed', 
  'club-manager-dashboard', 'club-os', 'club-pricing', 'club-pro', 'clubs', 'coach', 'coaches', 'community-guidelines', 'compare', 'competition', 
  'competition-automation', 'competition-flow', 'competition-intelligence', 'competition-operations', 'competitions', 'confirm-official', 'contact', 
  'contributor-studio', 'cookies', 'copyright', 'create', 'credential', 'dashboard', 'data-distribution', 'demo', 'developers', 'discover', 'download', 'earnings', 
  'editorial-policy', 'eko-2026', 'eko2026', 'email-logs', 'embed', 'explore', 'fan', 'fan-leaderboard', 'fan-leaderboards', 'fan-league', 
  'fan-missions', 'fan-zone', 'fans', 'fantasy', 'fasu', 'fixtures', 'football-command', 'forgot-password', 'games', 'gate', 'gatig', 'gatig-2026', 
  'gatig-command', 'graphics', 'hall-of-fame', 'help', 'help-centre', 'how-it-works', 'id', 'identity', 'install', 'institution', 'institution-compare', 
  'institution-console', 'institution-leaderboards', 'institution-rankings', 'institutions', 'join', 'lineup-dashboard', 'live', 'login', 'manager', 
  'match', 'match-centre', 'match-data-integrity', 'match-day', 'match-desk', 'match-documents', 'match-event', 'match-operator', 'match-preparation', 
  'match-sheet-entry', 'match-video', 'matches', 'media', 'media-command', 'my-cards', 'my-club', 'my-skor', 'my-teams', 'news', 'newsroom', 'nfpl', 
  'notifications', 'npfl', 'nuga2026', 'nuga28', 'oauth', 'oou', 'operations', 'opportunities', 'organizer', 'organizer-hub', 'organizer-report', 
  'organizer-terms', 'organizers', 'p', 'partner-activation', 'partner-demo', 'partner-growth', 'partnerships', 'pass', 'passes', 'platform', 
  'plans', 'platform-control', 'player', 'premium', 'player-hub', 'player-transfer-consent', 'players', 'poll', 'predict', 'prediction-growth', 'prediction-influence', 
  'pricing', 'privacy', 'production-security', 'products', 'profile', 'pulse', 'rankings', 'records', 'referee', 'referee-dashboard', 'referees', 
  'register', 'report', 'report-error', 'reports', 'reset-password', 'results', 'rewards', 'scout', 'scout-dashboard', 'scouting-pro', 'search', 
  'season', 'season-review', 'select-role', 'settings', 'share-centre', 'sierra-leone-premier-league-updates', 'site', 'skor-id', 'slplu', 
  'sponsor-command', 'sponsor-portal', 'sponsor-report', 'sport', 'sport-engine', 'sport-event', 'sport-history', 'sports', 'sports-schedule', 
  'sports-search', 'squad', 'street', 'support', 'team-dashboard', 'team-of-the-week', 'teams', 'telegram-app', 'terms', 'tournament', 
  'tournament-dashboard', 'trending-athletes', 'trials', 'user', 'venue', 'venues', 'verify', 'wallet', 'waug', 'waug2026', 'widgets', 'write-for-skor'
];

$uri = (string) ($_SERVER['REQUEST_URI'] ?? '/');
$path = parse_url($uri, PHP_URL_PATH) ?: '/';
$segment = strtolower(explode('/', trim($path, '/'))[0] ?? '');

function skor_institution_exists(string $slug): bool {
  $key = 'sb_publishable_L-bP2QP1aGs0faAZAtpwyg_fpoi080X';
  $url = 'https://cqnvtzzenifzeojeotcx.supabase.co/rest/v1/rpc/resolve_public_institution_slug';
  $body = json_encode(['p_slug' => $slug]);
  $headers = ['apikey: ' . $key, 'Authorization: Bearer ' . $key, 'Content-Type: application/json', 'Accept: application/json'];
  $raw = false;
  if (function_exists('curl_init')) {
    $ch = curl_init($url);
    curl_setopt_array($ch, [CURLOPT_POST => true, CURLOPT_POSTFIELDS => $body, CURLOPT_RETURNTRANSFER => true, CURLOPT_CONNECTTIMEOUT => 2, CURLOPT_TIMEOUT => 4, CURLOPT_HTTPHEADER => $headers]);
    $raw = curl_exec($ch);
    $code = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);
    if ($code !== 200) return true; // lookup unavailable: never hide a page that may exist
  } else {
    return true;
  }
  if ($raw === false) return true;
  $data = json_decode((string) $raw, true);
  return is_array($data) && !empty($data['id']);
}

$found = $segment === ''
  || in_array($segment, KNOWN, true)
  || (preg_match('/^[a-z0-9][a-z0-9-]{1,79}$/', $segment) === 1 && skor_institution_exists($segment));

if (!$found) {
  http_response_code(404);
  header('X-Robots-Tag: noindex, nofollow');
}
header('Content-Type: text/html; charset=UTF-8');
header('Cache-Control: no-cache, no-store, must-revalidate');
readfile(__DIR__ . '/index.html');
