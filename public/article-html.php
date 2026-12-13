<?php
declare(strict_types=1);

function article_escape(string $text): string {
  return htmlspecialchars($text, ENT_QUOTES | ENT_SUBSTITUTE | ENT_HTML5, 'UTF-8');
}

function article_url(string $value): string {
  $value = trim($value);
  if ($value === '' || preg_match('/[\x00-\x20\x7f]/', $value) || strpos($value, '\\') !== false) return '';
  if (preg_match('/^[a-z][a-z0-9+.-]*:/i', $value)) {
    $parts = parse_url($value);
    if (!$parts || empty($parts['host']) || !in_array(strtolower($parts['scheme']), ['https', 'http'], true)) return '';
  }
  return $value;
}

function article_clean_node(DOMNode $node): string {
  if ($node instanceof DOMText) return article_escape($node->nodeValue ?? '');
  if (!$node instanceof DOMElement) return '';

  $tag = strtolower($node->tagName);
  if (in_array($tag, ['script','style','iframe','object','embed','form','input','button','textarea','select','option','svg','math','template'], true)) return '';
  $allowed = ['p','br','strong','b','em','i','u','s','blockquote','ul','ol','li','h1','h2','h3','h4','pre','code',
    'a','img','figure','figcaption','span','table','caption','thead','tbody','tfoot','tr','th','td','colgroup','col'];

  $children = '';
  foreach ($node->childNodes as $child) $children .= article_clean_node($child);
  if (!in_array($tag, $allowed, true)) return $children;

  $attributes = [];
  if ($tag === 'a') {
    $href = article_url($node->getAttribute('href'));
    if ($href !== '') $attributes['href'] = $href;
    if ($node->getAttribute('target') === '_blank') $attributes['target'] = '_blank';
    $attributes['rel'] = 'noopener noreferrer';
  }
  if ($tag === 'img') {
    $src = article_url($node->getAttribute('src'));
    if ($src === '') return '';
    $attributes = ['src' => $src, 'alt' => $node->getAttribute('alt'), 'loading' => 'lazy'];
  }
  if (in_array($tag, ['a', 'img'], true) && $node->hasAttribute('title')) $attributes['title'] = $node->getAttribute('title');
  if ($tag === 'th' && in_array($node->getAttribute('scope'), ['row','col','rowgroup','colgroup'], true)) $attributes['scope'] = $node->getAttribute('scope');
  foreach (['colspan' => ['th','td'], 'rowspan' => ['th','td'], 'span' => ['col','colgroup'], 'width' => ['img'], 'height' => ['img']] as $key => $tags) {
    if (in_array($tag, $tags, true) && preg_match('/^\d{1,5}$/D', $node->getAttribute($key))) $attributes[$key] = $node->getAttribute($key);
  }
  $html = '<' . $tag;
  foreach ($attributes as $key => $value) $html .= ' ' . $key . '="' . article_escape($value) . '"';
  $html .= '>';
  if (in_array($tag, ['br', 'img', 'col'], true)) return $html;
  $html .= $children . '</' . $tag . '>';

  if ($tag === 'table') {
    $caption = $node->getElementsByTagName('caption')->item(0);
    $label = $caption ? trim($caption->textContent) : '';
    return '<div class="ssr-table" tabindex="0" role="region" aria-label="' . article_escape($label ?: 'Article table') . '">' . $html . '</div>';
  }
  return $html;
}

function article_clean_html(string $html): string {
  if (!preg_match('/<[a-z][a-z0-9]*(?:\s|\/?>)/i', $html)) return nl2br(article_escape($html), false);
  if (!class_exists('DOMDocument')) throw new RuntimeException('PHP DOM extension required for article HTML.');
  $document = new DOMDocument();
  $loaded = $document->loadHTML('<!doctype html><html><head><meta charset="utf-8"></head><body>' . $html . '</body></html>', LIBXML_NONET | LIBXML_NOERROR | LIBXML_NOWARNING);
  if (!$loaded) throw new RuntimeException('Could not parse article HTML.');
  $body = $document->getElementsByTagName('body')->item(0);
  $result = '';
  if ($body) foreach ($body->childNodes as $node) $result .= article_clean_node($node);
  return $result;
}
