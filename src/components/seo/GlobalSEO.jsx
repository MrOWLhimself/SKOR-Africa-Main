import React from 'react';
import {useLocation} from 'react-router-dom';
import {routeMeta, SITE_URL} from '@/lib/routeMeta';
import {canonicalUrl} from '@/lib/siteUrl';

function upsert(selector, attrs, content){let el=document.head.querySelector(selector);if(!el){el=document.createElement('meta');Object.entries(attrs).forEach(([k,v])=>el.setAttribute(k,v));document.head.appendChild(el)}el.setAttribute('content',content)}
function canonical(href){let el=document.head.querySelector('link[rel="canonical"]');if(!el){el=document.createElement('link');el.rel='canonical';document.head.appendChild(el)}el.href=href}
function jsonLd(data){let el=document.head.querySelector('script[data-skor-global-schema]');if(!el){el=document.createElement('script');el.type='application/ld+json';el.dataset.skorGlobalSchema='1';document.head.appendChild(el)}el.textContent=JSON.stringify(data)}

export default function GlobalSEO(){
 const {pathname}=useLocation();
 React.useEffect(()=>{
  const m=routeMeta(pathname, SITE_URL); document.title=m.title; canonical(m.canonical);
  upsert('meta[name="description"]',{name:'description'},m.description); upsert('meta[name="robots"]',{name:'robots'},m.robots);
  upsert('meta[property="og:title"]',{property:'og:title'},m.title); upsert('meta[property="og:description"]',{property:'og:description'},m.description); upsert('meta[property="og:type"]',{property:'og:type'},m.type); upsert('meta[property="og:url"]',{property:'og:url'},m.canonical); upsert('meta[property="og:image"]',{property:'og:image'},m.image); upsert('meta[property="og:site_name"]',{property:'og:site_name'},'SKOR Africa');
  upsert('meta[name="twitter:card"]',{name:'twitter:card'},'summary_large_image'); upsert('meta[name="twitter:title"]',{name:'twitter:title'},m.title); upsert('meta[name="twitter:description"]',{name:'twitter:description'},m.description); upsert('meta[name="twitter:image"]',{name:'twitter:image'},m.image);
  jsonLd({'@context':'https://schema.org','@graph':[{'@type':'Organization','@id':`${SITE_URL}/#organization`,name:'SKOR Africa',url:canonicalUrl('/'),logo:`${SITE_URL}/icon-512.png`},{'@type':'WebSite','@id':`${SITE_URL}/#website`,url:canonicalUrl('/'),name:'SKOR Africa',publisher:{'@id':`${SITE_URL}/#organization`},potentialAction:{'@type':'SearchAction',target:`${SITE_URL}/search?q={search_term_string}`,'query-input':'required name=search_term_string'}},{'@type':'WebPage',url:m.canonical,name:m.title,description:m.description,isPartOf:{'@id':`${SITE_URL}/#website`}}]});
 },[pathname]); return null;
}
