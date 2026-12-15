<?php
declare(strict_types=1);
// SKOR News RSS 2.0 feed (/news/rss.xml): the 40 newest published stories, read live from the database.
const RSS_SITE = 'https://skor.africa';
const RSS_API = 'https://cqnvtzzenifzeojeotcx.supabase.co/rest/v1/blog_posts';
const RSS_KEY = 'sb_publishable_L-bP2QP1aGs0faAZAtpwyg_fpoi080X';

function rss_esc(string $v): string { return htmlspecialchars($v, ENT_XML1 | ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8'); }

$query = http_build_query([
  'select' => 'slug,title,subtitle,excerpt,seo_description,cover_image,cover_image_url,newsroom_section,category,author,author_name,published_at,updated_at',
  'status' => 'ilike.published', 'slug' => 'not.is.null',
  'published_at' => 'lte.' . gmdate('Y-m-d\TH:i:s\Z'),
  'order' => 'published_at.desc', 'limit' => 40,
], '', '&', PHP_QUERY_RFC3986);
$headers = ['apikey: ' . RSS_KEY, 'Accept: application/json'];
$body = false;
if (function_exists('curl_init')) {
  $c = curl_init(RSS_API . '?' . $query);
  curl_setopt_array($c, [CURLOPT_RETURNTRANSFER => true, CURLOPT_CONNECTTIMEOUT => 3, CURLOPT_TIMEOUT => 8, CURLOPT_HTTPHEADER => $headers]);
  $body = curl_exec($c);
  if (curl_getinfo($c, CURLINFO_RESPONSE_CODE) !== 200) $body = false;
  curl_close($c);
} else {
  $body = @file_get_contents(RSS_API . '?' . $query, false, stream_context_create(['http' => ['timeout' => 8, 'header' => implode("\r\n", $headers) . "\r\n"]]));
}
$rows = is_string($body) ? json_decode($body, true) : null;
header('Content-Type: application/rss+xml; charset=utf-8');
if (!is_array($rows)) { http_response_code(503); header('Retry-After: 120'); header('Cache-Control: no-store'); }
else header('Cache-Control: public, max-age=300, stale-while-revalidate=900');

$items = '';
foreach (is_array($rows) ? $rows : [] as $r) {
  if (empty($r['slug']) || empty($r['title'])) continue;
  $link = RSS_SITE . '/news/' . rawurlencode($r['slug']);
  $desc = (string) (($r['seo_description'] ?? '') ?: (($r['subtitle'] ?? '') ?: ($r['excerpt'] ?? '')));
  $date = strtotime((string) ($r['published_at'] ?? '')) ?: time();
  $img = (string) (($r['cover_image'] ?? '') ?: ($r['cover_image_url'] ?? ''));
  $author = trim((string) (($r['author'] ?? '') ?: ($r['author_name'] ?? ''))) ?: 'SKOR Africa Newsroom';
  $items .= '<item><title>' . rss_esc($r['title']) . '</title><link>' . rss_esc($link) . '</link><guid isPermaLink="true">' . rss_esc($link) . '</guid>'
    . '<pubDate>' . gmdate(DATE_RSS, $date) . '</pubDate><dc:creator>' . rss_esc($author) . '</dc:creator>'
    . '<category>' . rss_esc((string) (($r['newsroom_section'] ?? '') ?: (($r['category'] ?? '') ?: 'News'))) . '</category>'
    . ($desc !== '' ? '<description>' . rss_esc($desc) . '</description>' : '')
    . (preg_match('~^https://~', $img) ? '<media:content url="' . rss_esc($img) . '" medium="image"/>' : '')
    . '</item>';
}
echo '<?xml version="1.0" encoding="UTF-8"?>'
  . '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:media="http://search.yahoo.com/mrss/"><channel>'
  . '<title>SKOR News</title><link>' . RSS_SITE . '/news</link><description>African sport, reported from the ground up.</description><language>en</language>'
  . '<atom:link href="' . RSS_SITE . '/news/rss.xml" rel="self" type="application/rss+xml"/>'
  . '<image><url>' . RSS_SITE . '/icon-512.png</url><title>SKOR News</title><link>' . RSS_SITE . '/news</link></image>'
  . $items . '</channel></rss>';
