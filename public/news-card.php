<?php
declare(strict_types=1);
// SKOR News bite: 1080×1350 JPEG for Instagram (and anywhere a portrait story card is needed).
// /news-card.php?slug=<story slug>&t=<template>&v=<version>
// Templates (Instagram posts rotate through them so the feed looks varied; window is the default):
//   window  dark brand background, big headline with a section tag, a "window" card holding the subdeck and photo
//   fade    full photo fading into black, headline with the closing phrase highlighted in lime, hashtag strip
//   story   lime background with a faint SKOR pattern, white card with source, headline, photo inset, fading subdeck
//   lime    cover photo on top, lime headline card with date, section label and subdeck
// Drawn with GD; fonts in /fonts/card (OFL).

$slug = isset($_GET['slug']) ? (string) $_GET['slug'] : '';
if (!preg_match('/^[a-z0-9][a-z0-9\-]{0,200}$/i', $slug) || !function_exists('imagecreatetruecolor')) { http_response_code(404); exit; }
$tpl = isset($_GET['t']) ? (string) $_GET['t'] : 'window';
if (!in_array($tpl, ['window', 'fade', 'story', 'lime'], true)) $tpl = 'window';

const SB = 'https://cqnvtzzenifzeojeotcx.supabase.co';
const KEY = 'sb_publishable_L-bP2QP1aGs0faAZAtpwyg_fpoi080X';
function fetchBytes(string $url, array $headers = []): string|false {
  if (!function_exists('curl_init')) return false;
  $h = curl_init($url);
  curl_setopt_array($h, [CURLOPT_RETURNTRANSFER => true, CURLOPT_FOLLOWLOCATION => true, CURLOPT_CONNECTTIMEOUT => 4, CURLOPT_TIMEOUT => 12, CURLOPT_HTTPHEADER => $headers, CURLOPT_USERAGENT => 'SKOR-News-Card/1.0']);
  $data = curl_exec($h); $code = (int) curl_getinfo($h, CURLINFO_HTTP_CODE); curl_close($h);
  return $code >= 200 && $code < 300 && is_string($data) ? $data : false;
}
$auth = ['apikey: ' . KEY, 'Authorization: Bearer ' . KEY, 'Accept: application/json'];
$rows = fetchBytes(SB . '/rest/v1/blog_posts?select=title,subtitle,excerpt,slug,cover_image,cover_image_url,newsroom_section,published_at,status&status=ilike.published&slug=eq.' . rawurlencode($slug) . '&limit=1', $auth);
$post = $rows ? (json_decode($rows, true)[0] ?? null) : null;
if (!$post) { http_response_code(404); exit; }

header('Content-Type: image/jpeg');
header('Cache-Control: public, max-age=31536000, immutable');
header('X-Content-Type-Options: nosniff');

$W = 1080; $H = 1350;
$F = __DIR__ . '/fonts/card/';
$heavy = $F . 'Inter-ExtraBold.ttf'; $semi = $F . 'Inter-SemiBold.ttf'; $bebas = $F . 'BebasNeue-Regular.ttf';
$px = 96 / 72; // GD sizes are points; spacing is in pixels.
$c = imagecreatetruecolor($W, $H); imagealphablending($c, true);
$black = imagecolorallocate($c, 7, 9, 10); $white = imagecolorallocate($c, 255, 255, 255); $ink = imagecolorallocate($c, 10, 12, 13);
$lime = imagecolorallocate($c, 191, 254, 0); $grey = imagecolorallocate($c, 200, 205, 207); $mid = imagecolorallocate($c, 120, 128, 130);

// ---------- helpers ----------
function rrect($img, int $x1, int $y1, int $x2, int $y2, int $r, int $col): void {
  imagefilledrectangle($img, $x1 + $r, $y1, $x2 - $r, $y2, $col); imagefilledrectangle($img, $x1, $y1 + $r, $x2, $y2 - $r, $col);
  foreach ([[$x1 + $r, $y1 + $r], [$x2 - $r, $y1 + $r], [$x1 + $r, $y2 - $r], [$x2 - $r, $y2 - $r]] as [$cx, $cy]) imagefilledellipse($img, $cx, $cy, $r * 2, $r * 2, $col);
}
function textW(float $size, string $font, string $t): int { $b = imagettfbbox($size, 0, $font, $t); return $b[2] - $b[0]; }
function spacedW(float $size, string $font, string $t, float $gap): int { $w = 0; foreach (preg_split('//u', $t, -1, PREG_SPLIT_NO_EMPTY) as $ch) $w += textW($size, $font, $ch) + (int) $gap; return $w - (int) $gap; }
function spaced($img, float $size, int $x, int $y, int $col, string $font, string $t, float $gap): int {
  foreach (preg_split('//u', $t, -1, PREG_SPLIT_NO_EMPTY) as $ch) { imagettftext($img, $size, 0, $x, $y, $col, $font, $ch); $x += textW($size, $font, $ch) + (int) $gap; }
  return $x;
}
function wrapText(string $t, float $size, string $font, int $maxW): array {
  $lines = []; $line = '';
  foreach (explode(' ', $t) as $w) { $try = $line === '' ? $w : "$line $w"; if ($line !== '' && textW($size, $font, $try) > $maxW) { $lines[] = $line; $line = $w; } else $line = $try; }
  if ($line !== '') $lines[] = $line; return $lines;
}
function clipLines(array $lines, int $max): array { if (count($lines) <= $max) return $lines; $lines = array_slice($lines, 0, max(1, $max)); $lines[count($lines) - 1] = rtrim($lines[count($lines) - 1], ' ,.:;-') . '…'; return $lines; }
// Crop-to-fill a photo into a box; $bias moves the crop toward the top (faces) when the photo is taller.
function drawCover($c, $src, int $x, int $y, int $w, int $h, float $bias = 0.3): void {
  $sw = imagesx($src); $sh = imagesy($src); $k = max($w / $sw, $h / $sh);
  $cw = (int) round($w / $k); $ch = (int) round($h / $k);
  $sx = (int) (($sw - $cw) / 2); $sy = (int) max(0, min($sh - $ch, ($sh - $ch) * $bias));
  imagecopyresampled($c, $src, $x, $y, $sx, $sy, $w, $h, $cw, $ch);
}
// Anti-aliased rounded corners on an area that sits on a solid colour.
function roundCorners($c, int $x1, int $y1, int $x2, int $y2, int $r, array $bg): void {
  foreach ([[$x1, $y1, $x1 + $r, $y1 + $r], [$x2 - $r + 1, $y1, $x2 - $r + 1, $y1 + $r], [$x1, $y2 - $r + 1, $x1 + $r, $y2 - $r + 1], [$x2 - $r + 1, $y2 - $r + 1, $x2 - $r + 1, $y2 - $r + 1]] as $k => [$ox, $oy, $ccx, $ccy]) {
    for ($yy = 0; $yy < $r; $yy++) for ($xx = 0; $xx < $r; $xx++) {
      $px = $ox + $xx; $py = $oy + $yy;
      $d = hypot($px + 0.5 - $ccx, $py + 0.5 - $ccy);
      $cov = max(0.0, min(1.0, $r - $d + 0.5));
      if ($cov >= 1.0) continue;
      $p = imagecolorat($c, $px, $py); $pr = ($p >> 16) & 255; $pg = ($p >> 8) & 255; $pb = $p & 255;
      imagesetpixel($c, $px, $py, imagecolorallocate($c, (int) round($pr * $cov + $bg[0] * (1 - $cov)), (int) round($pg * $cov + $bg[1] * (1 - $cov)), (int) round($pb * $cov + $bg[2] * (1 - $cov))));
    }
  }
}
function logo($c, int $x, int $y, float $size, int $textCol, string $bebas): int {
  $mark = @imagecreatefrompng(__DIR__ . '/skor-mark.png');
  $mh = (int) round($size * 1.66); $mw = (int) round($mh * 239 / 256);
  if ($mark) { imagecopyresampled($c, $mark, $x, $y, 0, 0, $mw, $mh, imagesx($mark), imagesy($mark)); imagedestroy($mark); }
  $tx = $x + $mw + 14; imagettftext($c, $size, 0, $tx, $y + (int) round($mh * 0.8), $textCol, $bebas, 'SKÔR AFRICA');
  return $tx + textW($size, $bebas, 'SKÔR AFRICA');
}
function igGlyph($c, int $cx, int $cy, int $fg, int $bg): void {
  rrect($c, $cx - 15, $cy - 15, $cx + 15, $cy + 15, 9, $fg); rrect($c, $cx - 11, $cy - 11, $cx + 11, $cy + 11, 6, $bg);
  imagefilledellipse($c, $cx, $cy, 15, 15, $fg); imagefilledellipse($c, $cx, $cy, 8, 8, $bg); imagefilledellipse($c, $cx + 7, $cy - 7, 4, 4, $fg);
}
function qr($c, int $right, int $top, int $target, int $dark, int $light): void {
  $url = 'https://skor.africa/news/' . $GLOBALS['post']['slug'];
  $raw = fetchBytes(SB . '/functions/v1/qr-matrix-v1?text=' . rawurlencode($url));
  $q = $raw ? json_decode($raw, true) : null;
  if (!is_array($q) || empty($q['size'])) return;
  $n = (int) $q['size']; $cell = max(2, (int) floor($target / $n)); $qs = $cell * $n; $pad = 8;
  $x0 = $right - $qs - $pad * 2;
  rrect($c, $x0, $top, $x0 + $qs + $pad * 2, $top + $qs + $pad * 2, 10, $light);
  for ($i = 0; $i < $n * $n; $i++) if ($q['modules'][$i] === '1') { $cx = $x0 + $pad + ($i % $n) * $cell; $cy = $top + $pad + intdiv($i, $n) * $cell; imagefilledrectangle($c, $cx, $cy, $cx + $cell - 1, $cy + $cell - 1, $dark); }
}

// ---------- shared content ----------
$cover = (string) ($post['cover_image_url'] ?: $post['cover_image'] ?: '');
$photo = false;
if ($cover !== '') {
  if (str_contains($cover, '/storage/v1/object/public/')) $cover = str_replace('/storage/v1/object/public/', '/storage/v1/render/image/public/', $cover) . (str_contains($cover, '?') ? '&' : '?') . 'width=1400&quality=85&resize=contain';
  $bytes = fetchBytes($cover); $photo = $bytes ? @imagecreatefromstring($bytes) : false;
}
$tz = new DateTimeZone('Africa/Lagos');
$date = !empty($post['published_at']) ? (new DateTime((string) $post['published_at']))->setTimezone($tz)->format('M j Y') : '';
$sec = trim((string) ($post['newsroom_section'] ?? ''));
$labels = ['news' => 'NEWS BITE', 'match reports' => 'MATCH REPORT', 'match report' => 'MATCH REPORT', 'features' => 'FEATURE', 'analysis' => 'ANALYSIS', 'campus sports' => 'CAMPUS SPORT', 'campus sport' => 'CAMPUS SPORT', 'grassroots' => 'GRASSROOTS', 'football' => 'FOOTBALL', 'athletics' => 'ATHLETICS', 'interviews' => 'INTERVIEW', 'opinion' => 'OPINION'];
$label = $labels[strtolower($sec)] ?? ($sec !== '' ? mb_strtoupper($sec) : 'NEWS BITE');
$title = trim(preg_replace('/\s+/', ' ', (string) $post['title']));
$deck = trim(preg_replace('/\s+/', ' ', strip_tags((string) (($post['subtitle'] ?? '') ?: ($post['excerpt'] ?? '')))));
$deck = html_entity_decode($deck, ENT_QUOTES | ENT_HTML5, 'UTF-8'); $title = html_entity_decode($title, ENT_QUOTES | ENT_HTML5, 'UTF-8');

// ======================================================================
if ($tpl === 'window') {
  imagefill($c, 0, 0, $black);
  // Faint lime rings in the top right corner.
  imagesetthickness($c, 2);
  foreach ([260, 380, 500, 620] as $i => $r) imageellipse($c, 1040, 40, $r * 2, $r * 2, imagecolorallocatealpha($c, 191, 254, 0, 112 + $i * 3));
  imagesetthickness($c, 1);
  logo($c, 60, 60, 30, $white, $bebas);
  qr($c, $W - 60, 52, 84, $ink, $white);

  // Headline + inline section tag.
  $maxW = $W - 120; $tagSize = 17; $tagW = spacedW($tagSize, $heavy, $label, 4) + 44;
  foreach ([60, 56, 52, 48, 46] as $hs) { $all = wrapText($title, $hs, $heavy, $maxW); if (count($all) <= 3) break; }
  if (count($all) > 3) { $hs = 44; $all = wrapText($title, $hs, $heavy, $maxW); }
  $hl = clipLines($all, 4); $hh = (int) round($hs * $px * 1.12);
  $y = 214 + (int) ($hs * $px * 0.76);
  foreach ($hl as $i => $l) { imagettftext($c, $hs, 0, 60, $y, $white, $heavy, $l); if ($i < count($hl) - 1) $y += $hh; }
  $lastW = textW($hs, $heavy, end($hl));
  if (60 + $lastW + 24 + $tagW <= $W - 60) { $tx = 60 + $lastW + 24; $tyc = $y - (int) ($hs * $px * 0.36); }
  else { $tx = 60; $y += 70; $tyc = $y - 22; }
  rrect($c, $tx, $tyc - 26, $tx + $tagW, $tyc + 26, 26, $lime);
  spaced($c, $tagSize, $tx + 22, $tyc + 11, $ink, $heavy, $label, 4);
  $y += 58;
  $sub = trim($date . ($date !== '' ? '  ·  ' : '') . 'SKOR Newsroom');
  imagettftext($c, 21, 0, 60, $y, $grey, $semi, $sub);

  // Window card.
  $wx1 = 60; $wx2 = $W - 60; $wy1 = $y + 42; $wy2 = 1218; $pad = 34;
  rrect($c, $wx1, $wy1, $wx2, $wy2, 26, $white);
  rrect($c, $wx1, $wy1, $wx2, $wy1 + 70, 26, $lime); imagefilledrectangle($c, $wx1, $wy1 + 40, $wx2, $wy1 + 70, $lime);
  imagefilledrectangle($c, $wx1, $wy1 + 70, $wx2, $wy1 + 71, imagecolorallocate($c, 150, 200, 0));
  spaced($c, 17, $wx1 + $pad, $wy1 + 46, $ink, $heavy, $label, 4);
  foreach ([0, 1, 2] as $d) imagefilledellipse($c, $wx2 - $pad - 6 - $d * 22, $wy1 + 35, 11, 11, $ink);
  $iy = $wy1 + 71 + $pad; $innerW = $wx2 - $wx1 - $pad * 2;
  if ($deck !== '') {
    $ds = 22; $dh = (int) round($ds * $px * 1.42);
    $roomLines = $photo ? 3 : 8;
    $dl = clipLines(wrapText($deck, $ds, $semi, $innerW), $roomLines);
    $dy = $iy + (int) ($ds * $px * 0.76); $deckCol = imagecolorallocate($c, 40, 46, 48);
    foreach ($dl as $l) { imagettftext($c, $ds, 0, $wx1 + $pad, $dy, $deckCol, $semi, $l); $dy += $dh; }
    $iy = $dy - $dh + 34;
  }
  if ($photo && $wy2 - $pad - $iy > 120) {
    drawCover($c, $photo, $wx1 + $pad, $iy, $innerW, $wy2 - $pad - $iy, 0.3);
    roundCorners($c, $wx1 + $pad, $iy, $wx2 - $pad - 1, $wy2 - $pad - 1, 18, [255, 255, 255]);
  }

  // Footer: handle on the left, site pill on the right.
  $fy = 1290;
  igGlyph($c, 76, $fy - 9, $white, $black);
  imagettftext($c, 21, 0, 104, $fy, $white, $semi, '@skor.africa');
  $pill = 'skor.africa/news'; $pw = textW(20, $heavy, $pill) + 48;
  rrect($c, $W - 60 - $pw, $fy - 34, $W - 60, $fy + 16, 25, $lime);
  imagettftext($c, 20, 0, $W - 60 - $pw + 24, $fy + 1, $ink, $heavy, $pill);
}

// ======================================================================
elseif ($tpl === 'fade') {
  imagefill($c, 0, 0, $black);
  if ($photo) drawCover($c, $photo, 0, 0, $W, 1080, 0.25);
  for ($y = 0; $y < 240; $y++) { $a = (int) (127 - (1 - $y / 240) * 60); imageline($c, 0, $y, $W, $y, imagecolorallocatealpha($c, 0, 0, 0, $a)); }
  for ($y = 520; $y < $H; $y++) { $a = (int) max(0, 127 - (($y - 520) / 480) * 127); imageline($c, 0, $y, $W, $y, imagecolorallocatealpha($c, 7, 9, 10, $a)); }
  logo($c, 60, 60, 30, $white, $bebas);
  qr($c, $W - 60, 52, 84, $ink, $white);

  // Highlight the closing phrase: the part after a colon/dash if short, else the last two words.
  $words = explode(' ', $title); $n = count($words);
  $hiFrom = max(0, $n - ($n > 5 ? 2 : 1));
  if (preg_match('/^(.*[:—–-])\s+(\S+(?:\s+\S+){0,3})$/u', $title, $m)) $hiFrom = count(explode(' ', $m[1]));
  $maxW = $W - 120;
  foreach ([60, 56, 52, 48, 44, 40] as $hs) { $all = wrapText($title, $hs, $heavy, $maxW - 30); if (count($all) <= 4) break; }
  $hl = clipLines($all, 4); $hh = (int) round($hs * $px * 1.2);
  $bottom = 1150; $y = $bottom - (count($hl) - 1) * $hh;
  // Section label above the headline.
  spaced($c, 18, 60, $y - (int) ($hs * $px) - 26, $lime, $heavy, $label, 5);
  $wi = 0; $space = textW($hs, $heavy, 'a b') - textW($hs, $heavy, 'ab');
  foreach ($hl as $l) {
    $x = 60;
    foreach (explode(' ', $l) as $w) {
      $ww = textW($hs, $heavy, $w); $hi = $wi >= $hiFrom;
      if ($hi) imagefilledrectangle($c, $x - 12, $y - (int) ($hs * $px * 0.86), $x + $ww + 12, $y + (int) ($hs * $px * 0.22), $lime);
      imagettftext($c, $hs, 0, $x, $y, $hi ? $ink : $white, $heavy, $w);
      $x += $ww + $space; $wi++;
    }
    $y += $hh;
  }
  // Hashtag strip.
  $tag = '#' . str_replace(' ', '', ucwords(strtolower($label)));
  $hy = 1222;
  imagettftext($c, 21, 0, 60, $hy, $lime, $heavy, '#SKORAfrica');
  imagettftext($c, 21, 0, 60 + textW(21, $heavy, '#SKORAfrica') + 22, $hy, $grey, $semi, $tag);
  if ($date !== '') imagettftext($c, 21, 0, $W - 60 - textW(21, $semi, $date), $hy, $grey, $semi, $date);
  imagefilledrectangle($c, 60, 1250, $W - 60, 1251, imagecolorallocate($c, 52, 58, 60));
  $fy = 1300;
  igGlyph($c, 76, $fy - 9, $white, $black);
  imagettftext($c, 21, 0, 104, $fy, $white, $semi, '@skor.africa');
  imagettftext($c, 22, 0, $W - 60 - textW(22, $heavy, 'skor.africa'), $fy, $white, $heavy, 'skor.africa');
}

// ======================================================================
elseif ($tpl === 'story') {
  imagefill($c, 0, 0, $lime);
  // Faint repeating SKÔR pattern.
  $pat = imagecolorallocate($c, 178, 238, 0);
  for ($row = -1; $row < 8; $row++) for ($col = -1; $col < 4; $col++) imagettftext($c, 120, 12, $col * 420 + ($row % 2) * 210, $row * 200 + 150, $pat, $bebas, 'SKÔR');
  // Logos row.
  $lw = 60 + 52 + 14 + textW(28, $bebas, 'SKÔR AFRICA') + 26;
  rrect($c, 56, 52, 56 + $lw - 60 + 30, 52 + 76, 38, $ink);
  logo($c, 80, 64, 28, $white, $bebas);
  $lbw = spacedW(17, $heavy, $label, 4) + 48;
  rrect($c, $W - 56 - $lbw, 64, $W - 56, 116, 26, $ink);
  spaced($c, 17, $W - 56 - $lbw + 24, 99, $lime, $heavy, $label, 4);

  // White card.
  $kx1 = 56; $kx2 = $W - 56; $ky1 = 160; $ky2 = 1214; $pad = 44; $innerW = $kx2 - $kx1 - $pad * 2;
  rrect($c, $kx1, $ky1, $kx2, $ky2, 34, $white);
  // Source row.
  imagefilledellipse($c, $kx1 + $pad + 28, $ky1 + $pad + 28, 56, 56, $ink);
  $mark = @imagecreatefrompng(__DIR__ . '/skor-mark.png');
  if ($mark) { imagecopyresampled($c, $mark, $kx1 + $pad + 12, $ky1 + $pad + 11, 0, 0, 32, 34, imagesx($mark), imagesy($mark)); imagedestroy($mark); }
  imagettftext($c, 20, 0, $kx1 + $pad + 72, $ky1 + $pad + 22, $ink, $heavy, 'SKOR Newsroom');
  imagettftext($c, 17, 0, $kx1 + $pad + 72, $ky1 + $pad + 52, $mid, $semi, trim($date . ($date !== '' ? '  ·  ' : '') . '@skor.africa'));
  foreach ([0, 1, 2] as $d) imagefilledellipse($c, $kx2 - $pad - 6 - $d * 18, $ky1 + $pad + 28, 9, 9, $mid);
  // Headline.
  foreach ([48, 45, 42, 39, 36, 34] as $hs) { $all = wrapText($title, $hs, $heavy, $innerW); if (count($all) <= 4) break; }
  $hl = clipLines($all, 4); $hh = (int) round($hs * $px * 1.14);
  $y = $ky1 + $pad + 92 + (int) ($hs * $px * 0.76);
  foreach ($hl as $i => $l) { imagettftext($c, $hs, 0, $kx1 + $pad, $y, $ink, $heavy, $l); if ($i < count($hl) - 1) $y += $hh; }
  $iy = $y + 34;
  // Photo inset; the subdeck below fades out into the card.
  $ds = 21; $dh = (int) round($ds * $px * 1.45);
  $deckRoom = $deck !== '' ? 3 * $dh + 30 : 0;
  $ph = $ky2 - $pad - $iy - $deckRoom;
  if ($photo && $ph > 160) {
    drawCover($c, $photo, $kx1 + $pad, $iy, $innerW, $ph, 0.3);
    roundCorners($c, $kx1 + $pad, $iy, $kx2 - $pad - 1, $iy + $ph - 1, 22, [255, 255, 255]);
    $iy += $ph + 30;
  }
  if ($deck !== '') {
    $max = max(1, (int) floor(($ky2 - 20 - $iy) / $dh));
    $dl = array_slice(wrapText($deck, $ds, $semi, $innerW), 0, $max);
    $dy = $iy + (int) ($ds * $px * 0.76); $deckCol = imagecolorallocate($c, 52, 58, 60);
    foreach ($dl as $l) { imagettftext($c, $ds, 0, $kx1 + $pad, $dy, $deckCol, $semi, $l); $dy += $dh; }
    $fadeTop = $iy + (int) ($dh * 0.9);
    for ($yy = $fadeTop; $yy < $ky2 - 22; $yy++) { $a = (int) max(0, 127 - (($yy - $fadeTop) / max(1, $ky2 - 22 - $fadeTop)) * 127); imageline($c, $kx1 + $pad, $yy, $kx2 - $pad, $yy, imagecolorallocatealpha($c, 255, 255, 255, $a)); }
  }
  // Footer pills.
  $fy = 1282;
  $p1 = '@skor.africa'; $p1w = 44 + 16 + textW(20, $semi, $p1) + 28;
  $p2 = 'skor.africa'; $p2w = textW(20, $heavy, $p2) + 52;
  $sx = (int) (($W - ($p1w + 16 + $p2w)) / 2);
  rrect($c, $sx, $fy - 32, $sx + $p1w, $fy + 18, 25, $ink);
  igGlyph($c, $sx + 38, $fy - 7, $white, $ink);
  imagettftext($c, 20, 0, $sx + 66, $fy + 1, $white, $semi, $p1);
  $sx2 = $sx + $p1w + 16;
  rrect($c, $sx2, $fy - 32, $sx2 + $p2w, $fy + 18, 25, $ink);
  imagettftext($c, 20, 0, $sx2 + 26, $fy + 1, $lime, $heavy, $p2);
}

// ======================================================================
else { // lime
  imagefill($c, 0, 0, $black);
  if ($photo) drawCover($c, $photo, 0, 0, $W, 1180, 0.3);
  for ($y = 860; $y < $H; $y++) { $a = (int) max(0, 127 - (($y - 860) / 260) * 127); imageline($c, 0, $y, $W, $y, imagecolorallocatealpha($c, 7, 9, 10, $a)); }
  for ($y = 0; $y < 260; $y++) { $a = (int) (127 - (1 - $y / 260) * 55); imageline($c, 0, $y, $W, $y, imagecolorallocatealpha($c, 0, 0, 0, $a)); }
  rrect($c, 56, 56, 138 + textW(36, $bebas, 'SKÔR AFRICA') + 30, 132, 38, $white);
  $mark = @imagecreatefrompng(__DIR__ . '/skor-mark.png');
  if ($mark) { imagecopyresampled($c, $mark, 74, 64, 0, 0, 56, 60, imagesx($mark), imagesy($mark)); imagedestroy($mark); }
  imagettftext($c, 36, 0, 138, 112, $ink, $bebas, 'SKÔR AFRICA');
  qr($c, $W - 56, 56, 100, $ink, $white);

  $cx1 = 76; $cx2 = $W - 76; $cy1 = 700; $cy2 = 1196;
  imagefilledrectangle($c, $cx1, $cy1, $cx2, $cy2, $lime);
  imagettftext($c, 22, 0, $cx1 + 46, $cy1 + 66, $ink, $semi, $date);
  $lw = spacedW(20, $heavy, $label, 5);
  $lx2 = $cx2 - 46; $lx1 = $lx2 - $lw - 44;
  imagefilledrectangle($c, $lx1, $cy1 + 30, $lx2, $cy1 + 82, $ink);
  spaced($c, 20, $lx1 + 22, $cy1 + 67, $lime, $heavy, $label, 5);

  $maxW = ($cx2 - 46) - ($cx1 + 46);
  $top = $cy1 + 124; $room = ($cy2 - 40) - $top;
  foreach ([[50, 25], [46, 24], [42, 23], [38, 22], [35, 21], [32, 20]] as [$hs, $ds]) {
    $all = wrapText($title, $hs, $heavy, $maxW); $hl = clipLines($all, 3); $hh = (int) round($hs * $px * 1.14);
    $dl = $deck !== '' ? clipLines(wrapText($deck, $ds, $semi, $maxW), 4) : []; $dh = (int) round($ds * $px * 1.42);
    $need = (int) ($hs * $px * 0.76) + (count($hl) - 1) * $hh + ($dl ? 40 + (int) ($ds * $px * 0.76) + (count($dl) - 1) * $dh + 8 : 0);
    if (count($all) <= 3 && $need <= $room) break;
  }
  $ty = $top + (int) ($hs * $px * 0.76);
  foreach ($hl as $l) { imagettftext($c, $hs, 0, $cx1 + 46, $ty, $ink, $heavy, $l); $ty += $hh; }
  if ($dl) {
    $dy = $ty - $hh + 30; imagefilledrectangle($c, $cx1 + 46, $dy, $cx1 + 110, $dy + 4, $ink);
    $dy += 28 + (int) ($ds * $px * 0.76); $deckCol = imagecolorallocate($c, 34, 44, 8);
    foreach ($dl as $l) { imagettftext($c, $ds, 0, $cx1 + 46, $dy, $deckCol, $semi, $l); $dy += $dh; }
  }
  $fy = 1282;
  igGlyph($c, 104, $fy - 12, $white, $black);
  imagettftext($c, 24, 0, 140, $fy, $white, $semi, '@skor.africa');
  imagefilledrectangle($c, 372, $fy - 30, 374, $fy + 6, $grey);
  imagettftext($c, 26, 0, $W - 76 - textW(26, $heavy, 'skor.africa'), $fy, $white, $heavy, 'skor.africa');
  imagefilledrectangle($c, 0, $H - 8, $W, $H, $lime);
}

if ($photo) imagedestroy($photo);
imageinterlace($c, true);
imagejpeg($c, null, 88); imagedestroy($c);
