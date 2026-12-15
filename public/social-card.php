<?php
declare(strict_types=1);

$path = isset($_GET['path']) ? (string) $_GET['path'] : '/';
if ($path === '' || $path[0] !== '/') $path = '/' . $path;
$version = max(1, (int) ($_GET['v'] ?? 1));
header('Content-Type: image/png');
header('Cache-Control: public, max-age=31536000, immutable');
header('X-Content-Type-Options: nosniff');

function requestBytes(string $url, ?string $postBody = null): string|false {
  if (!function_exists('curl_init')) return false;
  $h = curl_init($url);
  $options = [CURLOPT_RETURNTRANSFER => true, CURLOPT_FOLLOWLOCATION => true, CURLOPT_CONNECTTIMEOUT => 3, CURLOPT_TIMEOUT => 8, CURLOPT_USERAGENT => 'SKOR-Social-Card/1.0'];
  if ($postBody !== null) $options += [CURLOPT_POST => true, CURLOPT_POSTFIELDS => $postBody, CURLOPT_HTTPHEADER => ['Content-Type: application/json']];
  curl_setopt_array($h, $options); $data = curl_exec($h); $code = (int) curl_getinfo($h, CURLINFO_HTTP_CODE); curl_close($h);
  return $code >= 200 && $code < 300 && is_string($data) ? $data : false;
}
function fontPath(): ?string {
  $candidates = ['/tmp/skor-share-bold.ttf','/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf','/usr/share/fonts/truetype/liberation2/LiberationSans-Bold.ttf'];
  foreach ($candidates as $candidate) if (is_readable($candidate)) return $candidate;
  $download = requestBytes('https://fonts.gstatic.com/s/inter/v18/UcC73FwrK3iLTeHuS_nVMrMxCp50SjIa1ZL7W0Q5nw.woff2');
  if ($download && @file_put_contents('/tmp/skor-share-bold.woff2', $download)) return null;
  return null;
}
function textLines(string $text, int $maxChars, int $maxLines): array {
  $words = preg_split('/\s+/', trim($text)); $lines = []; $line = '';
  foreach ($words as $word) { $next = trim($line . ' ' . $word); if (mb_strlen($next) > $maxChars && $line !== '') { $lines[] = $line; $line = $word; if (count($lines) >= $maxLines - 1) break; } else $line = $next; }
  if ($line !== '' && count($lines) < $maxLines) $lines[] = $line;
  if (count($words) && count($lines) === $maxLines && mb_strlen(implode(' ', $lines)) < mb_strlen($text)) $lines[$maxLines - 1] = rtrim($lines[$maxLines - 1], '., ') . '...';
  return $lines;
}
function drawText($image, string $text, int $x, int $y, int $size, int $color, ?string $font): void {
  if ($font && function_exists('imagettftext')) imagettftext($image, $size, 0, $x, $y, $color, $font, $text);
  else imagestring($image, 5, $x, max(0, $y - 18), $text, $color);
}

$payload = json_encode(['path' => $path, 'query' => '', 'card_source' => true], JSON_UNESCAPED_SLASHES);
$raw = requestBytes('https://cqnvtzzenifzeojeotcx.supabase.co/functions/v1/social-preview-v1', $payload);
$decoded = $raw ? json_decode($raw, true) : null;
$meta = is_array($decoded) && !empty($decoded['success']) ? ($decoded['data'] ?? []) : [];
$title = (string) ($meta['title'] ?? 'SKOR Africa');
$description = (string) ($meta['description'] ?? 'African sports competition data and digital infrastructure.');
$sourceImage = (string) ($meta['source_image'] ?? '');
$entity = strtoupper(str_replace('_', ' ', (string) ($meta['entity_type'] ?? 'SPORTS')));

if (!function_exists('imagecreatetruecolor')) { readfile(__DIR__ . '/icon-512.png'); exit; }
// Match share image (1200x630): crests, team names, score or kick-off, competition and round.
$card = is_array($meta['match_card'] ?? null) ? $meta['match_card'] : null;
if ($card) {
  $font = fontPath();
  $c = imagecreatetruecolor(1200, 630);
  $bg = imagecolorallocate($c, 7, 9, 12); $panel = imagecolorallocate($c, 16, 20, 26); $white = imagecolorallocate($c, 243, 245, 241);
  $muted = imagecolorallocate($c, 150, 156, 150); $lime = imagecolorallocate($c, 191, 254, 0);
  imagefill($c, 0, 0, $bg);
  imagefilledrectangle($c, 0, 0, 1200, 10, $lime);
  imagefilledrectangle($c, 60, 120, 1140, 500, $panel);
  $center = static function ($img, string $text, int $cx, int $y, int $size, int $color, ?string $font): void {
    if ($font && function_exists('imagettfbbox')) { $b = imagettfbbox($size, 0, $font, $text); $w = $b[2] - $b[0]; imagettftext($img, $size, 0, (int) ($cx - $w / 2), $y, $color, $font, $text); }
    else imagestring($img, 5, max(0, $cx - (int) (strlen($text) * 4.5)), max(0, $y - 18), $text, $color);
  };
  drawText($c, 'SKOR NEWS', 60, 82, 26, $white, $font);
  $comp = trim((string) ($card['competition'] ?? '') . (!empty($card['round']) ? '  ·  ' . $card['round'] : ''));
  if ($comp !== '') $center($c, mb_strtoupper(mb_substr($comp, 0, 60)), 600, 175, 18, $lime, $font);
  foreach ([['home', 300], ['away', 900]] as [$side, $cx]) {
    $logo = (string) ($card[$side . '_logo'] ?? '');
    $bytes = $logo !== '' ? requestBytes($logo) : false; $src = $bytes ? @imagecreatefromstring($bytes) : false;
    $box = 150; $top = 205;
    imagefilledrectangle($c, $cx - $box / 2 - 8, $top - 8, $cx + $box / 2 + 8, $top + $box + 8, $white);
    if ($src) { $sw = imagesx($src); $sh = imagesy($src); $k = min($box / $sw, $box / $sh); $dw = max(1, (int) ($sw * $k)); $dh = max(1, (int) ($sh * $k)); imagecopyresampled($c, $src, (int) ($cx - $dw / 2), (int) ($top + ($box - $dh) / 2), 0, 0, $dw, $dh, $sw, $sh); imagedestroy($src); }
    else $center($c, mb_strtoupper(mb_substr((string) ($card[$side] ?? '?'), 0, 1)), $cx, $top + 105, 64, $bg, $font);
    foreach (array_slice(textLines((string) ($card[$side] ?? ''), 20, 2), 0, 2) as $i => $line) $center($c, $line, $cx, 412 + $i * 34, 24, $white, $font);
  }
  $hasScore = isset($card['home_score'], $card['away_score']) && $card['home_score'] !== null && $card['away_score'] !== null;
  $center($c, $hasScore ? $card['home_score'] . ' - ' . $card['away_score'] : 'vs', 600, 330, $hasScore ? 78 : 56, $white, $font);
  $center($c, (string) ($card['status'] ?? ''), 600, 385, 20, $lime, $font);
  if (!empty($card['date'])) { $d = strtotime((string) $card['date']); if ($d) $center($c, date('j F Y', $d), 600, 470, 16, $muted, $font); }
  drawText($c, 'Timeline, lineups, ratings and stats', 60, 580, 16, $muted, $font);
  drawText($c, 'SKOR.AFRICA', 990, 580, 18, $lime, $font);
  imagepng($c, null, 6); imagedestroy($c); exit;
}
// Player share image (1200x630): photo, name, position/team, top honour, four stats and the average SKOR rating.
$pc = is_array($meta['player_card'] ?? null) ? $meta['player_card'] : null;
if ($pc) {
  $font = fontPath();
  $c = imagecreatetruecolor(1200, 630);
  $bg = imagecolorallocate($c, 7, 9, 10); $surface = imagecolorallocate($c, 17, 20, 22); $border = imagecolorallocate($c, 42, 49, 53);
  $white = imagecolorallocate($c, 244, 246, 245); $text2 = imagecolorallocate($c, 201, 208, 211); $muted = imagecolorallocate($c, 154, 163, 168);
  $lime = imagecolorallocate($c, 191, 254, 0); $green = imagecolorallocate($c, 123, 216, 143); $amber = imagecolorallocate($c, 245, 184, 46); $ink = imagecolorallocate($c, 11, 14, 15);
  $water = imagecolorallocate($c, 18, 22, 24);
  imagefill($c, 0, 0, $bg);
  if (!empty($pc['number'])) drawText($c, (string) $pc['number'], 430, 600, 420, $water, $font);
  // Photo panel (right), cover-cropped from the top
  $px = 790; $pw = 410; $ph = 630;
  imagefilledrectangle($c, $px, 0, 1200, 630, $surface);
  $photo = (string) ($pc['photo'] ?? '');
  if ($photo !== '') {
    if (str_contains($photo, '.supabase.co/storage/v1/object/public/')) $photo = str_replace('/storage/v1/object/public/', '/storage/v1/render/image/public/', $photo) . (str_contains($photo, '?') ? '&' : '?') . 'width=820&quality=80&resize=contain';
    $bytes = requestBytes($photo); $src = $bytes ? @imagecreatefromstring($bytes) : false;
    if ($src) { $sw = imagesx($src); $sh = imagesy($src); $k = max($pw / $sw, $ph / $sh); $cw = (int) ($pw / $k); $ch = (int) ($ph / $k); imagecopyresampled($c, $src, $px, 0, (int) (($sw - $cw) / 2), 0, $pw, $ph, $cw, $ch); imagedestroy($src); }
  }
  imagefilledrectangle($c, $px - 2, 0, $px, 630, $border);
  drawText($c, 'SKOR', 64, 84, 30, $lime, $font);
  drawText($c, !empty($pc['verified']) ? 'SKOR VERIFIED RECORD' : 'SKOR MATCH RECORD', 196, 80, 13, $muted, $font);
  // Name (up to 2 lines)
  $name = mb_strtoupper((string) ($pc['name'] ?? 'Player'));
  $lines = textLines($name, 18, 2); $size = max(...array_map('mb_strlen', $lines)) > 14 ? 46 : 56;
  $y = 170; foreach ($lines as $l) { drawText($c, $l, 64, $y, $size, $white, $font); $y += (int) ($size * 1.25); }
  $sub = implode('  ·  ', array_filter([(string) ($pc['position'] ?? ''), !empty($pc['number']) ? '#' . $pc['number'] : '', (string) ($pc['team'] ?? '')]));
  drawText($c, mb_substr($sub, 0, 48), 64, $y + 4, 19, $text2, $font);
  if (!empty($pc['honour'])) {
    // "GOLDEN BOOT · IHFL S6": long competition names shrink to initials plus the season.
    $comp = (string) ($pc['honour_comp'] ?? ''); $parts = preg_split('/\s+[—–-]\s+/u', $comp); $headName = trim($parts[0] ?? ''); $tail = trim($parts[1] ?? '');
    $season = preg_match('/season\s*(\d{1,2})\b/i', $tail . ' ' . $headName, $m) ? 'S' . $m[1] : (preg_match('/\b(20\d\d)\b/', $tail . ' ' . $headName, $m) ? $m[1] : '');
    $headName = trim(preg_replace('/\bseason\s*\d+\b|\b20\d\d\b/i', '', $headName));
    if (mb_strlen($headName) > 16) { $ws = array_filter(preg_split('/\s+/', $headName), fn($w) => !in_array(mb_strtolower($w), ['of','the','and','&','for','fc'], true)); $acr = array_filter($ws, fn($w) => preg_match('/^[A-Z0-9]{2,}$/', $w)); $headName = $acr ? implode(' ', $acr) : implode('', array_map(fn($w) => mb_strtoupper(mb_substr($w, 0, 1)), $ws)); }
    $h = mb_strtoupper((string) $pc['honour']) . ($headName !== '' ? '  ·  ' . mb_strtoupper(trim($headName . ' ' . $season)) : '');
    $tw = ($font && function_exists('imagettfbbox')) ? (function ($b) { return $b[2] - $b[0]; })(imagettfbbox(14, 0, $font, $h)) : mb_strlen($h) * 9;
    imagefilledrectangle($c, 64, $y + 30, 64 + min(690, $tw + 32), $y + 70, imagecolorallocate($c, 34, 44, 14));
    drawText($c, $h, 80, $y + 57, 14, $lime, $font);
  }
  // Stats + rating
  $stats = is_array($pc['stats'] ?? null) ? array_slice($pc['stats'], 0, 4) : [];
  $rating = $pc['rating'] ?? null; $cells = $stats; $cells[] = ['Avg rating', $rating ?? '–'];
  $n = count($cells); $gap = 12; $w = (int) ((790 - 64 - 40 - $gap * ($n - 1)) / $n); $top = 440;
  foreach ($cells as $i => [$label, $value]) {
    $x = 64 + $i * ($w + $gap);
    imagefilledrectangle($c, $x, $top, $x + $w, $top + 110, $surface); imagerectangle($c, $x, $top, $x + $w, $top + 110, $border);
    $col = $white;
    if ($label === 'Avg rating' && $rating !== null) { $r = (float) $rating; $col = $r >= 9 ? $lime : ($r >= 7 ? $green : $amber); }
    elseif ($i === 1) $col = $lime;
    $v = (string) $value;
    if ($font && function_exists('imagettfbbox')) { $b = imagettfbbox(34, 0, $font, $v); imagettftext($c, 34, 0, (int) ($x + ($w - ($b[2] - $b[0])) / 2), $top + 58, $col, $font, $v); $b = imagettfbbox(11, 0, $font, mb_strtoupper((string) $label)); imagettftext($c, 11, 0, (int) ($x + ($w - ($b[2] - $b[0])) / 2), $top + 90, $muted, $font, mb_strtoupper((string) $label)); }
    else { imagestring($c, 5, $x + 10, $top + 30, $v, $col); imagestring($c, 3, $x + 10, $top + 70, (string) $label, $muted); }
  }
  drawText($c, 'SKOR.AFRICA', 64, 600, 15, $white, $font);
  if (!empty($pc['competition'])) drawText($c, mb_substr((string) $pc['competition'], 0, 46), 250, 600, 13, $muted, $font);
  imagepng($c, null, 6); imagedestroy($c); exit;
}
$canvas = imagecreatetruecolor(1200, 630); imagealphablending($canvas, true); imagesavealpha($canvas, true);
$black = imagecolorallocate($canvas, 6, 10, 8); $white = imagecolorallocate($canvas, 250, 252, 250); $muted = imagecolorallocate($canvas, 180, 187, 181); $green = imagecolorallocate($canvas, 191, 254, 0); $line = imagecolorallocate($canvas, 43, 53, 46);
imagefill($canvas, 0, 0, $black);
for ($i = 0; $i < 420; $i++) { $alpha = 115 + (int) (($i / 420) * 12); $shade = imagecolorallocatealpha($canvas, 30, 65, 25, min(127, $alpha)); imageline($canvas, 780 + $i, 0, 1200, 420 - $i, $shade); }
imagefilledrectangle($canvas, 0, 0, 18, 630, $green); imagefilledrectangle($canvas, 72, 82, 148, 88, $green);

if ($sourceImage !== '') {
  $bytes = requestBytes($sourceImage); $source = $bytes ? @imagecreatefromstring($bytes) : false;
  if ($source) { $sw = imagesx($source); $sh = imagesy($source); $boxX=860; $boxY=110; $boxW=270; $boxH=270; $scale=min($boxW/$sw,$boxH/$sh); $dw=max(1,(int)($sw*$scale)); $dh=max(1,(int)($sh*$scale)); imagefilledrectangle($canvas,$boxX-12,$boxY-12,$boxX+$boxW+12,$boxY+$boxH+12,$white); imagecopyresampled($canvas,$source,$boxX+(int)(($boxW-$dw)/2),$boxY+(int)(($boxH-$dh)/2),0,0,$dw,$dh,$sw,$sh); imagedestroy($source); }
}

$font = fontPath(); drawText($canvas, 'SKOR AFRICA', 72, 68, 25, $white, $font); drawText($canvas, $entity . '  •  VERIFIED DATA', 72, 128, 14, $green, $font);
$y = 205; foreach (textLines($title, 31, 3) as $lineText) { drawText($canvas, $lineText, 72, $y, 42, $white, $font); $y += 58; }
$y += 18; foreach (textLines($description, 70, 2) as $lineText) { drawText($canvas, $lineText, 72, $y, 17, $muted, $font); $y += 27; }
imageline($canvas, 72, 555, 1128, 555, $line); drawText($canvas, 'LIVE SCORES  •  FIXTURES  •  STANDINGS  •  PLAYER HISTORY', 72, 595, 13, $green, $font); drawText($canvas, 'SKOR.AFRICA', 955, 595, 14, $white, $font);
imagepng($canvas, null, 6); imagedestroy($canvas);
