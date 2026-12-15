<?php
// Google News sitemap proxy: stories published in the last two days, generated live from the database.
// ?scope=all serves /news/sitemap.xml: every SKOR News address (hub, sections, competitions, authors, stories, reports).
$scope = ($_GET['scope'] ?? '') === 'all' ? 'news-all' : 'news';
$upstream = 'https://cqnvtzzenifzeojeotcx.supabase.co/functions/v1/site-sitemap-live-v34?type=' . $scope;
$context = stream_context_create(['http' => ['method' => 'GET', 'timeout' => 12, 'ignore_errors' => true, 'header' => "Accept: application/xml\r\nUser-Agent: SKOR-Sitemap-Proxy/1.0\r\n"]]);
$xml = @file_get_contents($upstream, false, $context);
header('Content-Type: application/xml; charset=utf-8');
if ($xml === false || strpos($xml, '<urlset') === false) {
  http_response_code(503);
  header('Cache-Control: no-store');
  echo '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:news="http://www.google.com/schemas/sitemap-news/0.9"></urlset>';
  exit;
}
header('Cache-Control: public, max-age=300, stale-while-revalidate=600');
header('X-SKOR-Sitemap-Source: live-news');
echo $xml;
