import React from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";

// Team logos for any screen that only has team ids/names (fixtures, results, tables). Every crest rendered in the same
// moment is fetched in ONE query (batched), cached for 30 minutes and shared across the app.
const cache = new Map();          // id -> { logo, color } | null
let pending = new Map();          // id -> [resolve]
let timer = null;

function flush() {
  const batch = pending; pending = new Map(); timer = null;
  const ids = [...batch.keys()];
  const chunks = []; for (let i = 0; i < ids.length; i += 150) chunks.push(ids.slice(i, i + 150));
  Promise.all(chunks.map((c) => supabase.from("teams").select("id,logo_url,home_color").in("id", c).then(({ data }) => data || [], () => [])))
    .then((rows) => {
      const byId = new Map(rows.flat().map((t) => [String(t.id), { logo: t.logo_url || null, color: t.home_color || null }]));
      batch.forEach((resolvers, id) => { const v = byId.get(id) || null; cache.set(id, v); resolvers.forEach((r) => r(v)); });
    });
}

export function loadTeamLogo(id) {
  const key = String(id || "");
  if (!key) return Promise.resolve(null);
  if (cache.has(key)) return Promise.resolve(cache.get(key));
  return new Promise((resolve) => {
    if (!pending.has(key)) pending.set(key, []);
    pending.get(key).push(resolve);
    if (!timer) timer = setTimeout(flush, 30);
  });
}

export function useTeamLogo(id, given) {
  const { data } = useQuery({ queryKey: ["team-logo", String(id || "")], queryFn: () => loadTeamLogo(id), enabled: !!id && !given, staleTime: 30 * 60 * 1000 });
  return given ? { logo: given, color: null } : data || null;
}

const initialsOf = (name) => { const w = String(name || "?").replace(/[^\p{L}\p{N}\s]/gu, "").split(/\s+/).filter(Boolean); return (w.length > 1 ? w.slice(0, 2).map((x) => x[0]).join("") : (w[0] || "?").slice(0, 2)).toUpperCase(); };

/**
 * A team crest: the team's (or its club's) logo, or initials on the team colour when there is no logo.
 * Pass `logo` when the screen already has it; otherwise pass `id` and it is looked up.
 */
export default function TeamCrest({ id, name, logo, size = 28, className = "", rounded = "rounded-lg" }) {
  const info = useTeamLogo(id, logo);
  const [broken, setBroken] = React.useState(false);
  const src = !broken ? info?.logo || null : null;
  const style = { width: size, height: size, ...(src ? {} : { background: info?.color || undefined }) };
  return (
    <span className={`inline-grid shrink-0 place-items-center overflow-hidden ${rounded} ${src ? "bg-white" : info?.color ? "" : "bg-white/10"} ${className}`} style={style} aria-hidden="true">
      {src ? <img src={src} alt="" loading="lazy" onError={() => setBroken(true)} className="h-full w-full object-contain p-[8%]" />
        : <span className="font-black leading-none text-white" style={{ fontSize: Math.max(8, Math.round(size * 0.36)) }}>{initialsOf(name)}</span>}
    </span>
  );
}
