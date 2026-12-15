<?php
declare(strict_types=1);
// SKOR News bite: 1080×1350 JPEG for Instagram (and anywhere a portrait story card is needed).
// /news-card.php?slug=<story slug>&v=<version>. Cover photo, white headline card, date, section label,
// SKOR logo, QR to the story, @skor.africa footer. Drawn with GD; fonts in /fonts/card (OFL).

$slug = isset($_GET['slug']) ? (string) $_GET['slug'] : '';
if (!preg_match('/^[a-z0-9][a-z0-9\-]{0,200}$/i', $slug) || !function_exists('imagecreatetruecolor')) { http_response_code(404); exit; }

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
$c = imagecreatetruecolor($W, $H); imagealphablending($c, true);
$black = imagecolorallocate($c, 7, 9, 10); $white = imagecolorallocate($c, 255, 255, 255); $ink = imagecolorallocate($c, 10, 12, 13);
$muted = imagecolorallocate($c, 40, 44, 46); $red = imagecolorallocate($c, 228, 37, 43); $lime = imagecolorallocate($c, 191, 254, 0); $grey = imagecolorallocate($c, 200, 205, 207);
imagefill($c, 0, 0, $black);

// Cover photo: fills the card area, cropped toward the top third (faces), fades into the black footer.
$cover = (string) ($post['cover_image_url'] ?: $post['cover_image'] ?: '');
if ($cover !== '') {
  if (str_contains($cover, '/storage/v1/object/public/')) $cover = str_replace('/storage/v1/object/public/', '/storage/v1/render/image/public/', $cover) . (str_contains($cover, '?') ? '&' : '?') . 'width=1400&quality=85&resize=contain';
  $bytes = fetchBytes($cover); $src = $bytes ? @imagecreatefromstring($bytes) : false;
  if ($src) {
    $boxH = 1180; $sw = imagesx($src); $sh = imagesy($src); $k = max($W / $sw, $boxH / $sh);
    $cw = (int) round($W / $k); $ch = (int) round($boxH / $k);
    $sx = (int) (($sw - $cw) / 2); $sy = (int) max(0, min($sh - $ch, ($sh - $ch) * 0.3));
    imagecopyresampled($c, $src, 0, 0, $sx, $sy, $W, $boxH, $cw, $ch); imagedestroy($src);
  }
}
for ($y = 860; $y < $H; $y++) { $a = (int) max(0, 127 - (($y - 860) / 260) * 127); imageline($c, 0, $y, $W, $y, imagecolorallocatealpha($c, 7, 9, 10, $a)); }
for ($y = 0; $y < 260; $y++) { $a = (int) (127 - (1 - $y / 260) * 55); imageline($c, 0, $y, $W, $y, imagecolorallocatealpha($c, 0, 0, 0, $a)); }

function rrect($img, int $x1, int $y1, int $x2, int $y2, int $r, int $col): void {
  imagefilledrectangle($img, $x1 + $r, $y1, $x2 - $r, $y2, $col); imagefilledrectangle($img, $x1, $y1 + $r, $x2, $y2 - $r, $col);
  foreach ([[$x1 + $r, $y1 + $r], [$x2 - $r, $y1 + $r], [$x1 + $r, $y2 - $r], [$x2 - $r, $y2 - $r]] as [$cx, $cy]) imagefilledellipse($img, $cx, $cy, $r * 2, $r * 2, $col);
}
function textW(float $size, string $font, string $t): int { $b = imagettfbbox($size, 0, $font, $t); return $b[2] - $b[0]; }
function spaced($img, float $size, int $x, int $y, int $col, string $font, string $t, float $gap): int {
  foreach (preg_split('//u', $t, -1, PREG_SPLIT_NO_EMPTY) as $ch) { imagettftext($img, $size, 0, $x, $y, $col, $font, $ch); $x += textW($size, $font, $ch) + (int) $gap; }
  return $x;
}

// Logo (top left): white pill with the SKOR mark and wordmark.
rrect($c, 56, 56, 138 + textW(36, $bebas, 'SKÔR AFRICA') + 30, 132, 38, $white);
$mark = @imagecreatefrompng(__DIR__ . '/skor-mark.png');
if ($mark) { imagecopyresampled($c, $mark, 74, 64, 0, 0, 56, 60, imagesx($mark), imagesy($mark)); imagedestroy($mark); }
imagettftext($c, 36, 0, 138, 112, $ink, $bebas, 'SKÔR AFRICA');

// QR to the story (top right).
$url = 'https://skor.africa/news/' . $post['slug'];
$qr = fetchBytes(SB . '/functions/v1/qr-matrix-v1?text=' . rawurlencode($url));
$q = $qr ? json_decode($qr, true) : null;
if (is_array($q) && !empty($q['size'])) {
  $n = (int) $q['size']; $cell = max(3, (int) floor(100 / $n)); $qs = $cell * $n; $pad = 10;
  $x0 = $W - 56 - $qs - $pad * 2; $y0 = 56;
  rrect($c, $x0, $y0, $x0 + $qs + $pad * 2, $y0 + $qs + $pad * 2, 12, $white);
  for ($i = 0; $i < $n * $n; $i++) if ($q['modules'][$i] === '1') { $cx = $x0 + $pad + ($i % $n) * $cell; $cy = $y0 + $pad + intdiv($i, $n) * $cell; imagefilledrectangle($c, $cx, $cy, $cx + $cell - 1, $cy + $cell - 1, $ink); }
}

// Headline card.
$cx1 = 76; $cx2 = $W - 76; $cy1 = 700; $cy2 = 1196;
imagefilledrectangle($c, $cx1, $cy1, $cx2, $cy2, $lime);
$tz = new DateTimeZone('Africa/Lagos');
$date = !empty($post['published_at']) ? (new DateTime((string) $post['published_at']))->setTimezone($tz)->format('M j Y') : '';
imagettftext($c, 22, 0, $cx1 + 46, $cy1 + 66, $ink, $semi, $date);
$sec = trim((string) ($post['newsroom_section'] ?? ''));
$labels = ['news' => 'NEWS BITE', 'match reports' => 'MATCH REPORT', 'match report' => 'MATCH REPORT', 'features' => 'FEATURE', 'analysis' => 'ANALYSIS', 'campus sports' => 'CAMPUS SPORT', 'campus sport' => 'CAMPUS SPORT', 'grassroots' => 'GRASSROOTS', 'football' => 'FOOTBALL', 'athletics' => 'ATHLETICS', 'interviews' => 'INTERVIEW', 'opinion' => 'OPINION'];
$label = $labels[strtolower($sec)] ?? ($sec !== '' ? mb_strtoupper($sec) : 'NEWS BITE');
$lw = 0; foreach (preg_split('//u', $label, -1, PREG_SPLIT_NO_EMPTY) as $ch) $lw += textW(20, $heavy, $ch) + 5;
$lx2 = $cx2 - 46; $lx1 = $lx2 - $lw - 40;
imagefilledrectangle($c, $lx1, $cy1 + 30, $lx2, $cy1 + 82, $ink);
spaced($c, 20, $lx1 + 22, $cy1 + 67, $lime, $heavy, $label, 5);

// Headline (up to 3 lines) and subdeck (up to 3 lines) share the card; sizes step down until both fit.
$title = trim(preg_replace('/\s+/', ' ', (string) $post['title']));
$deck = trim(preg_replace('/\s+/', ' ', strip_tags((string) (($post['subtitle'] ?? '') ?: ($post['excerpt'] ?? '')))));
$maxW = ($cx2 - 46) - ($cx1 + 46);
$wrap = static function (string $t, float $size, string $font) use ($maxW): array {
  $lines = []; $line = '';
  foreach (explode(' ', $t) as $w) { $try = $line === '' ? $w : "$line $w"; if ($line !== '' && textW($size, $font, $try) > $maxW) { $lines[] = $line; $line = $w; } else $line = $try; }
  if ($line !== '') $lines[] = $line; return $lines;
};
$clip = static function (array $lines, int $max): array { if (count($lines) <= $max) return $lines; $lines = array_slice($lines, 0, $max); $lines[$max - 1] = rtrim($lines[$max - 1], ' ,.:;-') . '…'; return $lines; };
$top = $cy1 + 124; $bottom = $cy2 - 40; $room = $bottom - $top;
$px = 96 / 72; // GD sizes are points; spacing below is in pixels.
foreach ([[50, 25], [46, 24], [42, 23], [38, 22], [35, 21], [32, 20]] as [$hs, $ds]) {
  $all = $wrap($title, $hs, $heavy); $hl = $clip($all, 3); $hh = (int) round($hs * $px * 1.14);
  $dl = $deck !== '' ? $clip($wrap($deck, $ds, $semi), 4) : []; $dh = (int) round($ds * $px * 1.42);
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

// Footer: Instagram glyph + handle | site.
$fy = 1282;
imagesetthickness($c, 4);
imagearc($c, 104, $fy - 12, 40, 40, 0, 360, $white);
imagefilledellipse($c, 104, $fy - 12, 38, 38, $white); imagefilledellipse($c, 104, $fy - 12, 30, 30, $black);
rrect($c, 93, $fy - 23, 115, $fy - 1, 6, $white); rrect($c, 96, $fy - 20, 112, $fy - 4, 4, $black);
imageellipse($c, 104, $fy - 12, 10, 10, $white); imagefilledellipse($c, 109, $fy - 17, 3, 3, $white);
imagettftext($c, 24, 0, 140, $fy, $white, $semi, '@skor.africa');
imagefilledrectangle($c, 372, $fy - 30, 374, $fy + 6, $grey);
$site = 'skor.africa';
imagettftext($c, 26, 0, $W - 76 - textW(26, $heavy, $site), $fy, $white, $heavy, $site);
imagefilledrectangle($c, 0, $H - 8, $W, $H, $lime);

imageinterlace($c, true);
imagejpeg($c, null, 88); imagedestroy($c);
