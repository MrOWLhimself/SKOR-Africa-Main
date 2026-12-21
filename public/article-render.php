<?php
declare(strict_types=1);
require_once __DIR__ . '/article-html.php';

const ARTICLE_SITE = 'https://skor.africa';
const ARTICLE_API = 'https://cqnvtzzenifzeojeotcx.supabase.co/rest/v1/';
const ARTICLE_ANON_KEY = 'sb_publishable_L-bP2QP1aGs0faAZAtpwyg_fpoi080X';
const ARTICLE_FIELDS = 'id,slug,title,subtitle,excerpt,content,cover_image,cover_image_url,cover_image_alt,cover_image_credit,newsroom_section,category,source_type,source_name,author,author_name,author_slug,reading_time,view_count,published_at,created_at,updated_at,is_featured,featured_rank,is_trending,is_breaking,breaking_until,is_live_blog,live_blog_ended_at,competition_id,tournament_id,match_id,tags,game_id,status,seo_title,seo_description,seo_keywords,correction_note,corrected_at,club_id,player_id,youtube_video_id';

function article_read(string $table, array $query): array {
  $url = ARTICLE_API . $table . '?' . http_build_query($query, '', '&', PHP_QUERY_RFC3986);
  $headers = ['apikey: ' . ARTICLE_ANON_KEY, 'Accept: application/json'];
  if (function_exists('curl_init')) {
    $request = curl_init($url);
    curl_setopt_array($request, [CURLOPT_RETURNTRANSFER => true, CURLOPT_CONNECTTIMEOUT => 3, CURLOPT_TIMEOUT => 8, CURLOPT_HTTPHEADER => $headers]);
    $body = curl_exec($request);
    $status = curl_getinfo($request, CURLINFO_RESPONSE_CODE);
    curl_close($request);
    if ($status !== 200) throw new RuntimeException('Article data unavailable.');
  } else {
    $context = stream_context_create(['http' => ['timeout' => 8, 'header' => implode("\r\n", $headers) . "\r\n"]]);
    $body = @file_get_contents($url, false, $context);
  }
  if (!is_string($body)) throw new RuntimeException('Article data unavailable.');
  $rows = json_decode($body, true, 512, JSON_THROW_ON_ERROR);
  if (!is_array($rows) || !array_is_list($rows)) throw new RuntimeException('Invalid article response.');
  return $rows;
}

function article_find(string $key, ?callable $read = null): ?array {
  $read ??= 'article_read';
  $query = [
    'select' => ARTICLE_FIELDS,
    'status' => 'ilike.published',
    'or' => '(published_at.is.null,published_at.lte.' . gmdate('Y-m-d\TH:i:s\Z') . ')',
    'limit' => 1,
  ];
  $post = $read('blog_posts', $query + ['slug' => 'eq.' . $key])[0] ?? null;
  if (!$post) $post = $read('blog_posts', $query + ['id' => 'eq.' . $key])[0] ?? null;
  if (!is_array($post) || strtolower($post['status'] ?? '') !== 'published') return null;
  $publication = article_date($post['published_at'] ?? null);
  return $publication && $publication->getTimestamp() > time() ? null : $post;
}

function article_json(array $data): string {
  return json_encode($data, JSON_UNESCAPED_SLASHES | JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT | JSON_INVALID_UTF8_SUBSTITUTE | JSON_THROW_ON_ERROR);
}

function article_date(?string $value): ?DateTimeImmutable {
  if (!$value) return null;
  try { return new DateTimeImmutable($value); }
  catch (Exception $error) { return null; }
}

function article_time(DateTimeImmutable $date): string {
  return '<time datetime="' . article_escape($date->format(DATE_ATOM)) . '">' . article_escape($date->setTimezone(new DateTimeZone('Africa/Lagos'))->format('j F Y')) . '</time>';
}

function article_section(array $post): string {
  $category = (string) ($post['category'] ?? '');
  $section = (string) ($post['newsroom_section'] ?? '');
  if (in_array(strtolower($post['source_type'] ?? ''), ['verified_match_news','verified_match_data','official_data'], true) || stripos($section . ' ' . $category, 'match report') !== false) return 'Match Reports';
  return $section ?: ($category ?: 'News');
}

function article_section_slug(string $section): string {
  $map = ['Match Reports' => 'match-reports', 'Football' => 'football', 'Campus Sports' => 'campus-sport', 'Grassroots' => 'grassroots', 'Athletics' => 'athletics',
    'Features' => 'features', 'Interviews' => 'features', 'Data & Records' => 'analysis', 'Basketball' => 'basketball', 'Transfers' => 'transfers',
    "Women's Sport" => 'womens-sport', 'International' => 'international', 'Clubs' => 'clubs', 'GATIG' => 'gatig', 'WAUG' => 'waug'];
  return $map[$section] ?? 'football';
}

function article_absolute(string $value, string $canonical): string {
  $url = article_url($value);
  if ($url === '') return '';
  if (preg_match('~^https?://~i', $url)) return $url;
  if (str_starts_with($url, '//')) return 'https:' . $url;
  return str_starts_with($url, '/') ? ARTICLE_SITE . $url : substr($canonical, 0, strrpos($canonical, '/') + 1) . $url;
}

function article_document(array $post, ?array $profile, string $template): string {
  $esc = 'article_escape';
  $title = $post['title'];
  $canonical = ARTICLE_SITE . '/news/' . rawurlencode(($post['slug'] ?? '') ?: $post['id']);
  $published = article_date($post['published_at'] ?? $post['created_at'] ?? null);
  $modified = article_date($post['updated_at'] ?? null) ?? $published;
  $section = article_section($post);
  $image = article_absolute((string) (($post['cover_image'] ?? '') ?: ($post['cover_image_url'] ?? '')), $canonical);
  $imageAlt = ($post['cover_image_alt'] ?? '') ?: $title;
  // Widget shortcodes ([match-card id=…]) are drawn by the app; the server copy leaves them out.
  $body = article_clean_html(preg_replace('~<p>\s*\[(?:match-card|lineups|timeline|team-stats|standings|top-scorers|player-card|form-guide|bracket|potm|team-of-week|score-chart)[^\]]*\]\s*</p>|\[(?:match-card|lineups|timeline|team-stats|standings|top-scorers|player-card|form-guide|bracket|potm|team-of-week|score-chart)[^\]]*\]~i', '', (string) ($post['content'] ?? '')) ?? '');
  $text = trim(preg_replace('/\s+/u', ' ', html_entity_decode(strip_tags(str_replace('<', ' <', $body)), ENT_QUOTES | ENT_HTML5, 'UTF-8')) ?? '');
  $headline = ($post['seo_title'] ?? '') ?: $title;
  $description = ($post['seo_description'] ?? '') ?: (($post['excerpt'] ?? '') ?: (preg_match('/^.{0,160}/us', $text, $summary) ? $summary[0] : $title));
  $authorName = trim((string) (($profile['display_name'] ?? '') ?: (($post['author'] ?? '') ?: ($post['author_name'] ?? ''))));
  if ($authorName === '' || preg_match('/^sk[oô]r africa( newsroom| match centre)?$/iu', $authorName)) $authorName = 'SKOR Africa Newsroom';
  $authorPath = '/news/author/' . rawurlencode(($post['author_slug'] ?? '') ?: 'skor-africa-newsroom');
  $socialImage = $image ?: ARTICLE_SITE . '/icon-512.png';
  $schema = [
    '@context' => 'https://schema.org',
    '@type' => 'NewsArticle',
    '@id' => $canonical . '#article',
    'headline' => $title,
    'description' => $description,
    'image' => [$socialImage],
    'author' => ['@type' => ($profile['is_house'] ?? ($authorName === 'SKOR Africa Newsroom')) ? 'Organization' : 'Person',
      'name' => $authorName, 'url' => ARTICLE_SITE . $authorPath],
    'publisher' => ['@type' => 'NewsMediaOrganization', '@id' => ARTICLE_SITE . '/#organization', 'name' => 'SKOR Africa',
      'publishingPrinciples' => ARTICLE_SITE . '/editorial-policy', 'correctionsPolicy' => ARTICLE_SITE . '/editorial-policy#corrections',
      'logo' => ['@type' => 'ImageObject', 'url' => ARTICLE_SITE . '/icon-512.png']],
    'mainEntityOfPage' => ['@type' => 'WebPage', '@id' => $canonical],
    'articleSection' => $section,
    'articleBody' => $text,
    'inLanguage' => 'en',
    'isAccessibleForFree' => true,
  ];
  if ($published) $schema['datePublished'] = $published->format(DATE_ATOM);
  if ($modified) $schema['dateModified'] = $modified->format(DATE_ATOM);
  $robots = trim(strip_tags($body)) === '' ? 'noindex,follow' : 'index,follow,max-image-preview:large,max-snippet:-1,max-video-preview:-1';
  $crumbs = ['@context' => 'https://schema.org', '@type' => 'BreadcrumbList', 'itemListElement' => [
    ['@type' => 'ListItem', 'position' => 1, 'name' => 'SKOR News', 'item' => ARTICLE_SITE . '/news'],
    ['@type' => 'ListItem', 'position' => 2, 'name' => $section, 'item' => ARTICLE_SITE . '/news/' . article_section_slug($section)],
    ['@type' => 'ListItem', 'position' => 3, 'name' => $title, 'item' => $canonical]]];
  $headline = mb_strlen($headline) > 60 ? rtrim(mb_substr($headline, 0, 59)) . '…' : $headline;
  $description = mb_strlen($description) > 155 ? rtrim(mb_substr($description, 0, 154)) . '…' : $description;
  $head = '<title>' . $esc($headline . ' | SKOR News') . '</title>'
    . '<link rel="canonical" href="' . $esc($canonical) . '">';
  foreach (['description' => $description, 'robots' => $robots, 'twitter:card' => 'summary_large_image',
      'twitter:title' => $headline, 'twitter:description' => $description, 'twitter:image' => $socialImage] as $name => $value) {
    $head .= '<meta name="' . $name . '" content="' . $esc($value) . '">';
  }
  foreach (['og:type' => 'article', 'og:site_name' => 'SKOR Africa', 'og:title' => $headline, 'og:description' => $description,
      'og:image' => $socialImage, 'og:image:alt' => $imageAlt, 'og:url' => $canonical, 'article:section' => $section,
      'article:published_time' => $published?->format(DATE_ATOM) ?? '', 'article:modified_time' => $modified?->format(DATE_ATOM) ?? ''] as $property => $value) {
    if ($value !== '') $head .= '<meta property="' . $property . '" content="' . $esc($value) . '">';
  }
  $head .= '<script type="application/ld+json" data-skor-page-schema="1">' . article_json(['@context' => 'https://schema.org', '@graph' => [array_diff_key($schema, ['@context' => 1]), array_diff_key($crumbs, ['@context' => 1])]]) . '</script>'
    . '<link rel="stylesheet" href="/article-render.css">';

  ob_start();
  ?>
  <main class="ssr-story">
    <nav aria-label="Breadcrumb"><a href="/news">SKOR News</a> › <a href="/news/<?= $esc(article_section_slug($section)) ?>"><?= $esc($section) ?></a></nav>
    <article>
      <header>
        <p class="ssr-section"><?= $esc($section) ?></p>
        <h1><?= $esc($title) ?></h1>
        <?php if (!empty($post['subtitle']) || !empty($post['excerpt'])): ?>
          <p><?= $esc(($post['subtitle'] ?? '') ?: $post['excerpt']) ?></p>
        <?php endif; ?>
        <p>By <a rel="author" href="<?= $esc($authorPath) ?>"><?= $esc($authorName) ?></a>
          <?php if ($published): ?> · <?= article_time($published) ?><?php endif; ?>
          <?php if ($modified && (!$published || $modified->getTimestamp() - $published->getTimestamp() > 1800)): ?> · Updated <?= article_time($modified) ?><?php endif; ?>
        </p>
      </header>
      <?php if ($image !== ''): ?>
        <figure><img fetchpriority="high" src="<?= $esc($image) ?>" alt="<?= $esc($imageAlt) ?>">
          <?php if (!empty($post['cover_image_alt']) || !empty($post['cover_image_credit'])): ?>
            <figcaption><?= $esc($post['cover_image_alt'] ?? '') ?><?php if (!empty($post['cover_image_credit'])): ?>
              <span>Photo: <?= $esc($post['cover_image_credit']) ?></span><?php endif; ?></figcaption>
          <?php endif; ?>
        </figure>
      <?php endif; ?>
      <?php if (!empty($post['correction_note'])): ?><aside>Correction: <?= $esc($post['correction_note']) ?></aside><?php endif; ?>
      <?php if (!empty($post['competition_id'])): ?><p><a href="/competition/<?= rawurlencode($post['competition_id']) ?>">Competition page</a></p><?php endif; ?>
      <?php if (!empty($post['tournament_id']) && empty($post['competition_id'])): ?><p><a href="/tournament?id=<?= rawurlencode($post['tournament_id']) ?>">Tournament page</a></p><?php endif; ?>
      <div class="ssr-article-body"><?= $body ?></div>
      <p class="ssr-standards"><a href="/editorial-policy">Editorial standards</a> · <a href="/report-error">Report an error</a></p>
    </article>
  </main>
  <?php
  $markup = ob_get_clean();
  $template = preg_replace('~<title>.*?</title>|<link\s+rel="canonical"[^>]*>|<meta\s+(?:name="(?:description|robots|twitter:[^"]+)"|property="og:[^"]+")[^>]*>~is', '', $template);
  $template = preg_replace_callback('~</head>~i', static fn() => $head . '</head>', $template, 1);
  // The built shell keeps this boot-screen container on one line.
  $template = preg_replace_callback('~^\h*<div id="root">.*</div>\h*$~m', static fn() =>
    '<div id="root">' . $markup . '</div><script type="application/json" id="skor-initial-article">'
    . article_json(['post' => $post, 'author' => $profile]) . '</script>', $template, 1, $replaced);
  if (!$replaced) throw new RuntimeException('Article mount node missing from app template.');
  return $template;
}

function article_error(int $status): void {
  http_response_code($status);
  header('X-Robots-Tag: noindex, nofollow');
  if ($status === 503) header('Retry-After: 120');
  $title = $status === 404 ? 'Story not found' : 'Story temporarily unavailable';
  echo '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'
    . $title . ' | SKOR Africa</title><link rel="stylesheet" href="/article-render.css"><main class="ssr-story"><h1>'
    . $title . '</h1><p><a href="/news">Back to SKOR News</a></p></main></html>';
}

function article_serve(?callable $read = null): void {
  $read ??= 'article_read';
  header('Content-Type: text/html; charset=UTF-8');
  header('Cache-Control: no-store');
  $slug = $_GET['slug'] ?? '';
  if (!is_string($slug) || !preg_match('/^[a-z0-9][a-z0-9_-]{0,254}$/iD', $slug)) {
    article_error(404);
    return;
  }
  try {
    $post = article_find($slug, $read);
    if (!$post) {
      // A renamed story keeps working: the redirect map sends the old address to the new one.
      $moved = null;
      try { $moved = $read('news_redirects', ['select' => 'to_path', 'from_path' => 'eq./news/' . $slug, 'limit' => 1])[0]['to_path'] ?? null; } catch (Throwable $e) { $moved = null; }
      if (is_string($moved) && str_starts_with($moved, '/news/')) { header('Location: ' . $moved, true, 301); return; }
      article_error(404);
      return;
    }
    $canonicalSlug = ($post['slug'] ?? '') ?: $post['id'];
    $canonicalPath = '/news/' . rawurlencode($canonicalSlug);
    if ($slug !== $canonicalSlug || parse_url($_SERVER['REQUEST_URI'] ?? '', PHP_URL_PATH) !== $canonicalPath) {
      header('Location: ' . $canonicalPath, true, 301);
      return;
    }
    $profile = null;
    try {
      $profile = $read('newsroom_authors', ['select' => 'slug,display_name,photo_url,bio,is_house,x_handle',
        'slug' => 'eq.' . (($post['author_slug'] ?? '') ?: 'skor-africa-newsroom'), 'limit' => 1])[0] ?? null;
    } catch (Throwable $error) {
      error_log('Article author lookup failed: ' . $error->getMessage());
    }
    $template = @file_get_contents(__DIR__ . '/index.html');
    if ($template === false) throw new RuntimeException('Built app template missing.');
    echo article_document($post, $profile, $template);
  } catch (Throwable $error) {
    error_log('Public article rendering failed: ' . $error->getMessage());
    article_error(503);
  }
}

if (realpath($_SERVER['SCRIPT_FILENAME'] ?? '') === __FILE__) article_serve();
