<?php
declare(strict_types=1);
// /matches/<uuid> -> 301 /matches/<readable-slug>. Unknown ids fall through to the app as before.
$id = (string) ($_GET['id'] ?? '');
$slug = null;
if (preg_match('/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i', $id)) {
  $key = 'sb_publishable_L-bP2QP1aGs0faAZAtpwyg_fpoi080X';
  $url = 'https://cqnvtzzenifzeojeotcx.supabase.co/rest/v1/match_public_slugs?' . http_build_query(['select' => 'slug', 'match_id' => 'eq.' . strtolower($id), 'is_current' => 'eq.true', 'limit' => 1], '', '&', PHP_QUERY_RFC3986);
  $headers = ['apikey: ' . $key, 'Accept: application/json'];
  $body = false;
  if (function_exists('curl_init')) {
    $c = curl_init($url);
    curl_setopt_array($c, [CURLOPT_RETURNTRANSFER => true, CURLOPT_CONNECTTIMEOUT => 3, CURLOPT_TIMEOUT => 5, CURLOPT_HTTPHEADER => $headers]);
    $body = curl_exec($c);
    if (curl_getinfo($c, CURLINFO_RESPONSE_CODE) !== 200) $body = false;
    curl_close($c);
  } else {
    $body = @file_get_contents($url, false, stream_context_create(['http' => ['timeout' => 5, 'header' => implode("\r\n", $headers) . "\r\n"]]));
  }
  $rows = is_string($body) ? json_decode($body, true) : null;
  $slug = is_array($rows) && isset($rows[0]['slug']) && preg_match('/^[a-z0-9-]{3,200}$/', (string) $rows[0]['slug']) ? $rows[0]['slug'] : null;
}
if ($slug) {
  $params = $_GET; unset($params['id']);
  $qs = http_build_query($params);
  header('Cache-Control: public, max-age=3600');
  header('Location: /matches/' . $slug . ($qs !== '' ? '?' . $qs : ''), true, 301);
  exit;
}
// No readable address yet: keep the old behaviour (search engines get the server summary, browsers the app).
$_SERVER['REQUEST_URI'] = '/matches/' . $id;
$ua = (string) ($_SERVER['HTTP_USER_AGENT'] ?? '');
if (preg_match('/Googlebot|bingbot|DuckDuckBot|YandexBot|Applebot|OAI-SearchBot|ChatGPT-User|GPTBot|ClaudeBot|Claude-SearchBot|PerplexityBot/i', $ua)) {
  $_GET = ['path' => '/matches/' . $id];
  require __DIR__ . '/seo-render.php';
} elseif (preg_match('/facebookexternalhit|Facebot|WhatsApp|Twitterbot|LinkedInBot|Slackbot|Discordbot|TelegramBot|Pinterest/i', $ua)) {
  $_GET = ['path' => '/matches/' . $id];
  require __DIR__ . '/social-meta.php';
} else {
  require __DIR__ . '/spa-fallback.php';
}
