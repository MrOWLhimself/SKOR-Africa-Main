<?php
declare(strict_types=1);

header('Content-Type: text/html; charset=UTF-8');
// This response is selected by User-Agent in .htaccess. Never let a shared CDN
// reuse crawler HTML for a normal browser request to the same public URL.
header('Cache-Control: private, no-store, no-cache, must-revalidate, max-age=0');
header('Pragma: no-cache');
header('Expires: 0');
header('Vary: User-Agent');
header('X-Robots-Tag: noindex, follow');

$path = isset($_GET['path']) ? (string) $_GET['path'] : '/';
if ($path === '' || $path[0] !== '/') $path = '/' . $path;
$query = $_SERVER['QUERY_STRING'] ?? '';
parse_str($query, $queryValues);
unset($queryValues['path']);
$pageQuery = http_build_query($queryValues);

$fallback = [
  'title' => 'SKOR Africa | African Sports Competition Data',
  'description' => 'Follow African competitions, clubs, players, fixtures, results and sports stories on SKOR Africa.',
  'image' => 'https://skor.africa/icon-512.png',
  'url' => 'https://skor.africa' . $path . ($pageQuery ? '?' . $pageQuery : ''),
  'type' => 'website',
  'image_alt' => 'SKOR Africa',
];

$endpoint = 'https://cqnvtzzenifzeojeotcx.supabase.co/functions/v1/social-preview-v1';
$payload = json_encode(['path' => $path, 'query' => $pageQuery], JSON_UNESCAPED_SLASHES);
$response = false;
if (function_exists('curl_init')) {
  $handle = curl_init($endpoint);
  curl_setopt_array($handle, [CURLOPT_POST => true, CURLOPT_POSTFIELDS => $payload, CURLOPT_RETURNTRANSFER => true, CURLOPT_CONNECTTIMEOUT => 3, CURLOPT_TIMEOUT => 6, CURLOPT_HTTPHEADER => ['Content-Type: application/json']]);
  $response = curl_exec($handle);
  curl_close($handle);
} elseif (ini_get('allow_url_fopen')) {
  $context = stream_context_create(['http' => ['method' => 'POST', 'timeout' => 6, 'header' => "Content-Type: application/json\r\n", 'content' => $payload]]);
  $response = @file_get_contents($endpoint, false, $context);
}
$decoded = $response ? json_decode($response, true) : null;
$meta = is_array($decoded) && !empty($decoded['success']) && is_array($decoded['data']) ? array_merge($fallback, $decoded['data']) : $fallback;
require_once __DIR__.'/waug-public-data.php';
$waugMeta = waug_public_meta($path);
if ($waugMeta !== null) $meta = array_merge($fallback, $waugMeta);

function e($value): string { return htmlspecialchars((string) $value, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8'); }
$schemaType = $meta['type'] === 'article' ? 'NewsArticle' : ($meta['type'] === 'profile' ? 'Person' : 'WebPage');
$schema = ['@context' => 'https://schema.org', '@type' => $schemaType, 'name' => $meta['title'], 'description' => $meta['description'], 'url' => $meta['url'], 'image' => [$meta['image']]];
?>
<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title><?= e($meta['title']) ?></title>
  <meta name="description" content="<?= e($meta['description']) ?>">
  <link rel="canonical" href="<?= e($meta['url']) ?>">
  <meta property="og:type" content="<?= e($meta['type']) ?>">
  <meta property="og:site_name" content="SKOR Africa">
  <meta property="og:locale" content="en_NG">
  <meta property="og:title" content="<?= e($meta['title']) ?>">
  <meta property="og:description" content="<?= e($meta['description']) ?>">
  <meta property="og:url" content="<?= e($meta['url']) ?>">
  <meta property="og:image" content="<?= e($meta['image']) ?>">
  <meta property="og:image:secure_url" content="<?= e($meta['image']) ?>">
  <meta property="og:image:alt" content="<?= e($meta['image_alt']) ?>">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta property="og:image:type" content="image/png">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:site" content="@SkorAfrica">
  <meta name="twitter:title" content="<?= e($meta['title']) ?>">
  <meta name="twitter:description" content="<?= e($meta['description']) ?>">
  <meta name="twitter:image" content="<?= e($meta['image']) ?>">
  <meta name="twitter:image:alt" content="<?= e($meta['image_alt']) ?>">
  <script type="application/ld+json"><?= json_encode($schema, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_HEX_TAG | JSON_HEX_AMP) ?></script>
<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-9371028335002747"
     crossorigin="anonymous"></script>
</head>
<body style="background:#080d0a;color:#fff;font-family:Arial,sans-serif;padding:40px">
  <main><h1><?= e($meta['title']) ?></h1><p><?= e($meta['description']) ?></p><p><a style="color:#bffe00" href="<?= e($meta['url']) ?>">Open on SKOR Africa</a></p></main>
</body>
</html>
