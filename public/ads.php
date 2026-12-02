<?php
$upstream = 'https://cqnvtzzenifzeojeotcx.supabase.co/functions/v1/growth-measurement-v1?resource=ads.txt';
$context = stream_context_create(['http' => ['method' => 'GET', 'timeout' => 10, 'ignore_errors' => true, 'header' => "Accept: text/plain\r\nUser-Agent: SKOR-AdsTxt-Proxy/1.0\r\n"]]);
$content = @file_get_contents($upstream, false, $context);
if ($content === false) {
  http_response_code(503);
  $content = "# SKOR Africa ads.txt is temporarily unavailable\n";
}
header('Content-Type: text/plain; charset=utf-8');
header('Cache-Control: public, max-age=300, stale-while-revalidate=3600');
echo $content;
