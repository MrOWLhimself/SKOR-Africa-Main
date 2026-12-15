import React from "react";
import { Navigate, useParams, useLocation } from "react-router-dom";
import { NEWS, NEWS_SECTIONS, SECTION_ALIASES } from "@/lib/news";
import NewsList from "@/pages/news/NewsList";
import NewsArticle from "@/pages/news/NewsArticle";

// /news/<slug> is a section page when the slug names a section, otherwise a story.
export default function NewsSlug() {
  const { slug } = useParams();
  const { search } = useLocation();
  const s = String(slug || "").toLowerCase();
  if (s in SECTION_ALIASES) return <Navigate replace to={SECTION_ALIASES[s] ? `${NEWS}/${SECTION_ALIASES[s]}${search}` : NEWS} />;
  if (NEWS_SECTIONS.some((x) => x.slug === s)) return <NewsList kind="section" key={s} />;
  return <NewsArticle key={s} slugOverride={slug} />;
}
