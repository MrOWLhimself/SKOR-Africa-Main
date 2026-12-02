<?php
declare(strict_types=1);
$id = isset($_GET['id']) ? trim((string) $_GET['id']) : '';
if ($id === '') { header('Location: /competitions', true, 301); exit; }
$endpoint = 'https://cqnvtzzenifzeojeotcx.supabase.co/functions/v1/social-preview-v1';
$payload = json_encode(['path' => '/tournament', 'query' => 'id=' . rawurlencode($id)], JSON_UNESCAPED_SLASHES);
$response = false;
if (function_exists('curl_init')) {
  $handle = curl_init($endpoint);
  curl_setopt_array($handle, [CURLOPT_POST => true, CURLOPT_POSTFIELDS => $payload, CURLOPT_RETURNTRANSFER => true, CURLOPT_CONNECTTIMEOUT => 3, CURLOPT_TIMEOUT => 7, CURLOPT_HTTPHEADER => ['Content-Type: application/json']]);
  $response = curl_exec($handle); curl_close($handle);
}
$decoded = $response ? json_decode($response, true) : null;
$url = is_array($decoded) && !empty($decoded['data']['url']) ? (string) $decoded['data']['url'] : '/tournament/' . rawurlencode($id);
$parts = parse_url($url);
$target = isset($parts['path']) ? $parts['path'] : '/tournament/' . rawurlencode($id);
header('Cache-Control: public, max-age=3600');
header('Location: ' . $target, true, 301);
exit;
