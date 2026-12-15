import React from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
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
  tiktok: (
    <path fill="currentColor" d="M16.6 2h-3.3v13.2a2.9 2.9 0 1 1-2.9-2.9c.3 0 .6 0 .9.1V9a6.3 6.3 0 1 0 5.3 6.2V8.6a7.6 7.6 0 0 0 4.4 1.4V6.7a4.4 4.4 0 0 1-4.4-4.4V2z" />
  ),
  whatsapp: (
    <path fill="currentColor" d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.2-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5c-.2 0-.4.1-.6.3-.2.2-.8.8-.8 2s.8 2.3.9 2.5c.1.2 1.6 2.5 4 3.5 1.5.6 2 .7 2.8.6.4-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.1-1.2l-.5-.3z" />
  ),
  linkedin: (
    <g fill="currentColor">
      <path d="M4.98 3.5a2 2 0 1 1 0 4 2 2 0 0 1 0-4zM3.3 9h3.4v11.5H3.3zM9 9h3.2v1.6h.05c.45-.85 1.55-1.75 3.2-1.75 3.4 0 4.05 2.25 4.05 5.15v6.5h-3.4v-5.75c0-1.4 0-3.15-1.9-3.15s-2.2 1.5-2.2 3.05v5.85H9z" />
    </g>
  ),
};

// TikTok and the WhatsApp channel are added from site settings once the team fills them in.
export function useExtraSocials() {
  const { data } = useQuery({
    queryKey: ["site-socials"], staleTime: 600000,
    queryFn: async () => {
      const { data: rows } = await supabase.from("site_settings").select("key,value").in("key", ["social_tiktok_url", "whatsapp_channel_url"]);
      return Object.fromEntries((rows || []).map((r) => [r.key, String(r.value || "").trim()]));
    },
  });
  const ok = (u) => /^https:\/\/[^\s]+$/.test(u || "");
  return [
    ok(data?.social_tiktok_url) && { id: "tiktok", label: "TikTok", url: data.social_tiktok_url },
    ok(data?.whatsapp_channel_url) && { id: "whatsapp", label: "WhatsApp channel", url: data.whatsapp_channel_url },
  ].filter(Boolean);
}

export default function SocialLinks({ className = "", linkClassName = "", size = 18 }) {
  const extra = useExtraSocials();
  return (
    <ul className={className} aria-label="SKOR Africa on social media" style={{ listStyle: "none", margin: 0, padding: 0 }}>
      {[...SOCIAL_LINKS, ...extra].map((s) => (
        <li key={s.id} style={{ display: "inline-flex" }}>
          <a href={s.url} target="_blank" rel="noopener noreferrer me" aria-label={`SKOR Africa on ${s.label}`} title={s.label} className={linkClassName}>
            <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" focusable="false">{ICONS[s.id]}</svg>
          </a>
        </li>
      ))}
    </ul>
  );
}
