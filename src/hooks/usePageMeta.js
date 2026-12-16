/**
 * Route/page SEO override. GlobalSEO supplies safe defaults for every route;
 * usePageMeta refines dynamic or editorial pages with canonical/meta/schema data.
 */
import { useEffect } from "react";
import { DEFAULT_SEO } from '@/lib/routeMeta';
import { canonicalUrl, absoluteAssetUrl } from '@/lib/siteUrl';
import { completeEventSchema } from '@/lib/eventSchema';

function setMeta(property, content) {
  if (content === undefined || content === null || content === '') return;
  let el = document.querySelector(`meta[property="${property}"]`) || document.querySelector(`meta[name="${property}"]`);
  if (!el) {
    el = document.createElement("meta");
    if (property.startsWith("og:") || property.startsWith("article:")) el.setAttribute("property", property);
    else el.setAttribute("name", property);
    document.head.appendChild(el);
  }
  el.setAttribute("content", String(content));
}
function setCanonical(href){let el=document.head.querySelector('link[rel="canonical"]');if(!el){el=document.createElement('link');el.rel='canonical';document.head.appendChild(el)}el.href=href}
function setSchema(data){if(!data)return;let el=document.head.querySelector('script[data-skor-page-schema]');if(!el){el=document.createElement('script');el.type='application/ld+json';el.dataset.skorPageSchema='1';document.head.appendChild(el)}el.textContent=JSON.stringify(data)}

export function usePageMeta({ title, description, image, url, canonical, type = "website", robots, keywords, structuredData, imageAlt } = {}) {
  useEffect(() => {
    const resolvedTitle = title || DEFAULT_SEO.title;
    const resolvedDesc = (description || DEFAULT_SEO.description).slice(0, 300);
    const resolvedImage = absoluteAssetUrl(image || DEFAULT_SEO.image);
    const resolvedUrl = canonicalUrl(canonical || url || `${window.location.pathname}${window.location.search || ""}`);
    document.title = resolvedTitle;
    setCanonical(resolvedUrl);
    setMeta("description", resolvedDesc); setMeta("robots", robots || DEFAULT_SEO.robots); if(keywords)setMeta('keywords',keywords);
    setMeta("og:type", type); setMeta("og:site_name", "SKOR Africa"); setMeta("og:title", resolvedTitle); setMeta("og:description", resolvedDesc); setMeta("og:image", resolvedImage); setMeta("og:image:alt", imageAlt || resolvedTitle); setMeta("og:url", resolvedUrl); setMeta('og:locale','en_NG');
    setMeta("twitter:card", "summary_large_image"); setMeta("twitter:site", "@SkorAfrica"); setMeta("twitter:title", resolvedTitle); setMeta("twitter:description", resolvedDesc); setMeta("twitter:image", resolvedImage); setMeta('twitter:image:alt', imageAlt || resolvedTitle);
    if (structuredData) {
      const schema = completeEventSchema(JSON.parse(JSON.stringify(structuredData)), { description: resolvedDesc, image: resolvedImage });
      if (schema.url) schema.url = canonicalUrl(schema.url);
      if (schema.mainEntityOfPage) {
        if (typeof schema.mainEntityOfPage === "string") schema.mainEntityOfPage = canonicalUrl(schema.mainEntityOfPage);
        else if (schema.mainEntityOfPage["@id"]) schema.mainEntityOfPage["@id"] = canonicalUrl(schema.mainEntityOfPage["@id"]);
      }
      setSchema(schema);
    }
  }, [title, description, image, url, canonical, type, robots, keywords, structuredData, imageAlt]);
}
