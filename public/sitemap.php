<?php
// SKOR live sitemap proxy. Keeps https://skor.africa/sitemap.xml stable while the
// actual XML is generated from the live database on every request (with short cache).
$upstream = 'https://cqnvtzzenifzeojeotcx.supabase.co/functions/v1/site-sitemap-live-v34';
$context = stream_context_create([
  'http' => [
    'method' => 'GET',
    'timeout' => 12,
    'ignore_errors' => true,
    'header' => "Accept: application/xml\r\nUser-Agent: SKOR-Sitemap-Proxy/1.0\r\n"
  ]
]);
$xml = @file_get_contents($upstream, false, $context);
if ($xml === false || strpos($xml, '<urlset') === false) {
  http_response_code(503);
  header('Content-Type: application/xml; charset=utf-8');
  header('Cache-Control: no-store');
  echo '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"></urlset>';
  exit;
}
header('Content-Type: application/xml; charset=utf-8');
header('Cache-Control: public, max-age=300, stale-while-revalidate=3600');
header('X-SKOR-Sitemap-Source: live-database');
$waugUrls = '';
foreach (['', '/schedule', '/results', '/live', '/sports', '/medals', '/institutions', '/athletes', '/records', '/news', '/about'] as $suffix) {
  $url = 'https://skor.africa/waug2026'.$suffix;
  if (strpos($xml, '<loc>'.$url.'</loc>') === false) $waugUrls .= '<url><loc>'.$url.'</loc></url>';
}
require_once __DIR__.'/waug-public-data.php';
$lookup = waug_public_data('lookup');
foreach (['sports', 'institutions'] as $section) {
 foreach ($lookup[$section] ?? [] as $entry) {
  $slug = $entry['slug'] ?? $entry['id'] ?? null;
  if (!$slug) continue;
  $url = htmlspecialchars('https://skor.africa/waug2026/'.$section.'/'.rawurlencode($slug), ENT_XML1 | ENT_QUOTES, 'UTF-8');
  if (strpos($xml, '<loc>'.$url.'</loc>') === false) $waugUrls .= '<url><loc>'.$url.'</loc></url>';
 }
}
$sportUrls = '';
$sportRaw = @file_get_contents(__DIR__.'/sport-engines.json');
$sportJson = $sportRaw ? json_decode($sportRaw, true) : null;
$sportPaths = ['/sports', '/demo', '/demo/basketball', '/demo/volleyball', '/demo/tennis', '/demo/table-tennis', '/demo/athletics', '/case-studies', '/widgets', '/developers', '/ambassadors', '/ballers'];
if (is_array($sportJson)) foreach ($sportJson['engines'] as $eng) $sportPaths[] = '/sports/'.$eng['slug'];
foreach ($sportPaths as $sp) { $url = 'https://skor.africa'.$sp; if (strpos($xml, '<loc>'.$url.'</loc>') === false) $sportUrls .= '<url><loc>'.$url.'</loc><changefreq>weekly</changefreq><priority>0.8</priority></url>'; }
echo str_replace('</urlset>', $waugUrls.$sportUrls.'</urlset>', $xml);
