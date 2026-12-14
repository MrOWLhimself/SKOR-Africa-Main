import React from "react";
import { SOCIAL_LINKS } from "@/lib/brand";

const ICONS = {
  instagram: (
    <g fill="none" stroke="currentColor" strokeWidth="2">
      <rect x="3" y="3" width="18" height="18" rx="5" />
      <circle cx="12" cy="12" r="4" />
      <circle cx="17.5" cy="6.5" r="0.6" fill="currentColor" />
    </g>
  ),
  facebook: (
    <path fill="currentColor" d="M13.5 22v-8h2.8l.4-3.3h-3.2V8.6c0-.9.3-1.6 1.6-1.6h1.7V4.1c-.3 0-1.3-.1-2.5-.1-2.5 0-4.1 1.5-4.1 4.2v2.5H7.4V14h2.8v8h3.3z" />
  ),
  x: (
    <path fill="currentColor" d="M17.8 3h3.1l-6.8 7.7L22 21h-6.2l-4.9-6.4L5.3 21H2.2l7.2-8.3L1.9 3h6.4l4.4 5.8L17.8 3zm-1.1 16.2h1.7L7.4 4.7H5.6l11.1 14.5z" />
  ),
  youtube: (
    <g>
      <rect x="2" y="5" width="20" height="14" rx="4" fill="currentColor" />
      <path d="M10 9v6l5.2-3z" fill="var(--social-cut, #0a0a0a)" />
    </g>
  ),
  linkedin: (
    <g fill="currentColor">
      <path d="M4.98 3.5a2 2 0 1 1 0 4 2 2 0 0 1 0-4zM3.3 9h3.4v11.5H3.3zM9 9h3.2v1.6h.05c.45-.85 1.55-1.75 3.2-1.75 3.4 0 4.05 2.25 4.05 5.15v6.5h-3.4v-5.75c0-1.4 0-3.15-1.9-3.15s-2.2 1.5-2.2 3.05v5.85H9z" />
    </g>
  ),
};

export default function SocialLinks({ className = "", linkClassName = "", size = 18 }) {
  return (
    <ul className={className} aria-label="SKOR Africa on social media" style={{ listStyle: "none", margin: 0, padding: 0 }}>
      {SOCIAL_LINKS.map((s) => (
        <li key={s.id} style={{ display: "inline-flex" }}>
          <a href={s.url} target="_blank" rel="noopener noreferrer me" aria-label={`SKOR Africa on ${s.label}`} title={s.label} className={linkClassName}>
            <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" focusable="false">{ICONS[s.id]}</svg>
          </a>
        </li>
      ))}
    </ul>
  );
}
