import React, { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";
import { toast } from "sonner";
import { useNavigate } from "react-router-dom";
import { Search, ExternalLink, Settings, Eye, EyeOff, Globe, Trophy } from "lucide-react";
import { useSportEngineCatalog } from "@/hooks/useSportEngineCatalog";

const S = {
  bg: "#0D1117", surf: "#161B22", bdr: "rgba(255,255,255,0.08)",
  ac: "#BFFE00", w4: "rgba(255,255,255,0.4)", w6: "rgba(255,255,255,0.6)",
};

const ALL_STATUSES = ["All", "Draft", "Open", "Live", "Ended"];

const fmtDate = (d) => d ? new Date(d).toLocaleDateString("en-NG", { day: "numeric", month: "short", year: "numeric" }) : "—";

const statusStyle = {
  Draft: { bg: "rgba(100,116,139,0.2)", color: "#94a3b8", border: "rgba(100,116,139,0.3)" },
  Open: { bg: "rgba(34,197,94,0.15)", color: "#4ade80", border: "rgba(34,197,94,0.3)" },
  Live: { bg: "rgba(220,38,38,0.15)", color: "#f87171", border: "rgba(220,38,38,0.3)" },
  Ended: { bg: "rgba(100,116,139,0.15)", color: "#64748b", border: "rgba(100,116,139,0.2)" },
};

export default function AdminCompetitions() {
  const { data: sportCatalog = [] } = useSportEngineCatalog();
  const ALL_SPORTS = ["All", ...sportCatalog.map(s => s.name)];
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [sportFilter, setSportFilter] = useState("All");
  const [visFilter, setVisFilter] = useState("All");
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  const { data: competitions = [], isLoading } = useQuery({
    queryKey: ["admin-competitions"],
    queryFn: () => skor.entities.Competition.list("-created_date", 500),
  });

  const { data: allSeasons = [] } = useQuery({
    queryKey: ["admin-comp-seasons"],
    queryFn: () => skor.entities.Season.list("-created_date", 1000),
    enabled: competitions.length > 0,
  });

  const seasonCountMap = allSeasons.reduce((acc, s) => {
    if (s.competition_id) acc[s.competition_id] = (acc[s.competition_id] || 0) + 1;
    return acc;
  }, {});

  // Build a map: competition_id → array of season statuses
  const seasonStatusMap = allSeasons.reduce((acc, s) => {
    if (s.competition_id) {
      if (!acc[s.competition_id]) acc[s.competition_id] = [];
      acc[s.competition_id].push(s.status);
    }
    return acc;
  }, {});

  const computeStatus = (comp) => {
    const statuses = seasonStatusMap[comp.id] || [];
    if (statuses.includes("Live")) return "Live";
    if (statuses.includes("Open")) return "Open";
    if (statuses.length > 0 && statuses.every(s => s === "Ended")) return "Ended";
    if (comp.status === "Ended") return "Ended";
    if (comp.is_public !== false) return comp.status === "Open" || comp.status === "Live" ? comp.status : "Open";
    return comp.status || "Draft";
  };

  const togglePublic = async (comp) => {
    try {
      await skor.entities.Competition.update(comp.id, { is_public: !comp.is_public });
      queryClient.invalidateQueries({ queryKey: ["admin-competitions"] });
      toast.success(`${comp.name} is now ${!comp.is_public ? "Public" : "Private"}`);
    } catch { toast.error("Update failed"); }
  };

  const setStatus = async (comp, status) => {
    try {
      const updates = { status };
      if (status === "Open") { updates.is_public = true; }
      if (status === "Draft") { updates.is_public = false; }
      await skor.entities.Competition.update(comp.id, updates);
      queryClient.invalidateQueries({ queryKey: ["admin-competitions"] });
      toast.success(`${comp.name} → ${status}`);
    } catch { toast.error("Update failed"); }
  };

  const filtered = competitions.filter(c => {
    const computed = computeStatus(c);
    const q = search.toLowerCase();
    const matchesSearch = !q ||
      (c.name || "").toLowerCase().includes(q) ||
      (c.slug || "").toLowerCase().includes(q) ||
      (c.subdomain || "").toLowerCase().includes(q) ||
      (c.sport || "").toLowerCase().includes(q) ||
      (c.location_city || "").toLowerCase().includes(q) ||
      (c.created_by || "").toLowerCase().includes(q);
    const matchesStatus = statusFilter === "All" || computed === statusFilter;
    const matchesSport = sportFilter === "All" || c.sport === sportFilter;
    const matchesVis = visFilter === "All" || (visFilter === "Public" ? c.is_public !== false : c.is_public === false);
    return matchesSearch && matchesStatus && matchesSport && matchesVis;
  });

  const inp = { background: "rgba(255,255,255,0.06)", border: `1px solid ${S.bdr}`, borderRadius: 10, padding: "8px 12px", fontSize: 13, color: "#fff", outline: "none", width: "100%", boxSizing: "border-box" };

  return (
    <div style={{ fontFamily: "DM Sans, sans-serif", color: "#fff" }}>
      <div style={{display:"flex",justifyContent:"flex-end",marginBottom:14}}><button onClick={()=>navigate("/admin/competition-registry")} style={{background:S.ac,color:"#0D1117",border:0,borderRadius:10,padding:"9px 14px",fontWeight:900,cursor:"pointer"}}>+ Create / manage competition</button></div>
      {/* Filters */}
      <div style={{ display: "flex", flexWrap: "wrap", gap: 10, marginBottom: 16 }}>
        <div style={{ position: "relative", flex: "1 1 220px", minWidth: 200 }}>
          <Search style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", width: 15, height: 15, color: S.w4 }} />
          <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search name, slug, sport, city..." style={{ ...inp, paddingLeft: 32 }} />
        </div>

        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {ALL_STATUSES.map(s => (
            <button key={s} onClick={() => setStatusFilter(s)} style={{ background: statusFilter === s ? S.ac : "rgba(255,255,255,0.06)", color: statusFilter === s ? "#0D1117" : S.w6, border: `1px solid ${statusFilter === s ? S.ac : S.bdr}`, borderRadius: 999, padding: "5px 12px", fontSize: 11, fontWeight: 700, cursor: "pointer", whiteSpace: "nowrap" }}>{s}</button>
          ))}
        </div>

        <select value={sportFilter} onChange={e => setSportFilter(e.target.value)} style={{ ...inp, width: "auto", paddingRight: 28, cursor: "pointer" }}>
          {ALL_SPORTS.map(s => <option key={s} value={s}>{s}</option>)}
        </select>

        <div style={{ display: "flex", gap: 6 }}>
          {["All", "Public", "Private"].map(v => (
            <button key={v} onClick={() => setVisFilter(v)} style={{ background: visFilter === v ? S.ac : "rgba(255,255,255,0.06)", color: visFilter === v ? "#0D1117" : S.w6, border: `1px solid ${visFilter === v ? S.ac : S.bdr}`, borderRadius: 999, padding: "5px 12px", fontSize: 11, fontWeight: 700, cursor: "pointer" }}>{v}</button>
          ))}
        </div>
      </div>

      <p style={{ fontSize: 11, color: S.w4, marginBottom: 12 }}>{filtered.length} competition{filtered.length !== 1 ? "s" : ""}</p>

      {isLoading ? (
        <div style={{ textAlign: "center", padding: 60, color: S.w4 }}>
          <div style={{ width: 32, height: 32, border: `2px solid ${S.bdr}`, borderTopColor: S.ac, borderRadius: "50%", animation: "spin 0.8s linear infinite", margin: "0 auto 12px" }} />
          Loading competitions...
        </div>
      ) : filtered.length === 0 ? (
        <div style={{ textAlign: "center", padding: 60, background: S.surf, borderRadius: 16, border: `1px solid ${S.bdr}` }}>
          <p style={{ fontSize: 40, marginBottom: 12 }}>🏆</p>
          <p style={{ fontFamily: "Bebas Neue, sans-serif", fontSize: 22, marginBottom: 8 }}>No competitions found</p>
          <p style={{ fontSize: 13, color: S.w4 }}>Try adjusting your search or filters</p>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {filtered.map(comp => {
            const sub = comp.subdomain || comp.slug;
            const siteUrl = sub ? `https://skor.africa/competition/${comp.slug || sub}` : null;
            const seasonCount = seasonCountMap[comp.id] || comp.total_seasons || 0;
            const computedStatus = computeStatus(comp);
            const st = statusStyle[computedStatus] || statusStyle.Draft;
            return (
              <div key={comp.id} style={{ background: S.surf, border: `1px solid ${S.bdr}`, borderRadius: 14, padding: "14px 18px" }}>
                <div style={{ display: "flex", alignItems: "flex-start", gap: 14, flexWrap: "wrap" }}>
                  {/* Logo */}
                  <div style={{ width: 44, height: 44, borderRadius: 10, background: "rgba(191,254,0,0.08)", border: `1px solid rgba(191,254,0,0.2)`, display: "flex", alignItems: "center", justifyContent: "center", overflow: "hidden", flexShrink: 0 }}>
                    {comp.logo_url ? <img src={comp.logo_url} alt={comp.name} style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : <Trophy size={20} color={S.ac} />}
                  </div>

                  {/* Main info */}
                  <div style={{ flex: "1 1 200px", minWidth: 0 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 4 }}>
                      <p style={{ fontFamily: "Bebas Neue, sans-serif", fontSize: 18, color: "#fff", letterSpacing: 0.5 }}>{comp.name}</p>
                      <span style={{ background: st.bg, color: st.color, border: `1px solid ${st.border}`, borderRadius: 999, padding: "2px 8px", fontSize: 10, fontWeight: 800 }}>{computedStatus}</span>
                      {comp.status && comp.status !== computedStatus && (
                        <span style={{ background: "rgba(100,116,139,0.15)", color: "#94a3b8", border: "1px solid rgba(100,116,139,0.2)", borderRadius: 999, padding: "2px 8px", fontSize: 9, fontWeight: 700 }}>raw: {comp.status}</span>
                      )}
                      <span style={{ background: comp.is_public !== false ? "rgba(34,197,94,0.1)" : "rgba(100,116,139,0.15)", color: comp.is_public !== false ? "#4ade80" : "#64748b", border: `1px solid ${comp.is_public !== false ? "rgba(34,197,94,0.25)" : "rgba(100,116,139,0.2)"}`, borderRadius: 999, padding: "2px 8px", fontSize: 10, fontWeight: 700 }}>
                        {comp.is_public !== false ? "Public" : "Private"}
                      </span>
                    </div>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: "4px 14px", fontSize: 11, color: S.w4 }}>
                      <span>{comp.sport || "—"}</span>
                      {(comp.location_city || comp.location_state) && <span>📍 {[comp.location_city, comp.location_state].filter(Boolean).join(", ")}</span>}
                      <span>👤 {comp.created_by || comp.owner_email || "—"}</span>
                      {sub && <span style={{ fontFamily: "monospace", fontSize: 10 }}>🌐 {sub}.skor.africa</span>}
                      <span>📅 {seasonCount} season{seasonCount !== 1 ? "s" : ""}</span>
                      <span>Created: {fmtDate(comp.created_date)}</span>
                    </div>
                  </div>

                  {/* Actions */}
                  <div style={{ display: "flex", gap: 6, flexShrink: 0, flexWrap: "wrap", alignItems: "center" }}>
                    {siteUrl && (
                      <a href={siteUrl} target="_blank" rel="noreferrer" title="View public site" style={{ display: "inline-flex", alignItems: "center", gap: 5, background: "rgba(255,255,255,0.06)", border: `1px solid ${S.bdr}`, borderRadius: 8, padding: "6px 10px", fontSize: 11, fontWeight: 700, color: S.w6, textDecoration: "none" }}>
                        <Globe size={13} /> Site
                      </a>
                    )}
                    <button onClick={() => navigate(`/organizer/competition?id=${comp.id}`)} title="Manage" style={{ display: "inline-flex", alignItems: "center", gap: 5, background: S.ac, color: "#0D1117", border: "none", borderRadius: 8, padding: "6px 10px", fontSize: 11, fontWeight: 800, cursor: "pointer" }}>
                     <Settings size={13} /> Manage
                    </button>
                    <a href={`/competition/${comp.slug || comp.id}`} title="Open public page" style={{ display: "inline-flex", alignItems: "center", gap: 5, background: "rgba(255,255,255,0.06)", border: `1px solid ${S.bdr}`, borderRadius: 8, padding: "6px 10px", fontSize: 11, fontWeight: 700, color: S.w6, textDecoration: "none" }}>
                      <ExternalLink size={13} /> Preview
                    </a>
                    <button onClick={() => setStatus(comp, "Open")} title="Set Open" style={{ display: "inline-flex", alignItems: "center", gap: 4, background: "rgba(34,197,94,0.12)", border: "1px solid rgba(34,197,94,0.3)", borderRadius: 8, padding: "6px 10px", fontSize: 11, fontWeight: 700, color: "#4ade80", cursor: "pointer" }}>✅ Open</button>
                    <button onClick={() => setStatus(comp, "Draft")} title="Set Draft" style={{ display: "inline-flex", alignItems: "center", gap: 4, background: "rgba(100,116,139,0.12)", border: "1px solid rgba(100,116,139,0.3)", borderRadius: 8, padding: "6px 10px", fontSize: 11, fontWeight: 700, color: "#94a3b8", cursor: "pointer" }}>📝 Draft</button>
                    <button onClick={() => setStatus(comp, "Ended")} title="End Competition" style={{ display: "inline-flex", alignItems: "center", gap: 4, background: "rgba(220,38,38,0.1)", border: "1px solid rgba(220,38,38,0.25)", borderRadius: 8, padding: "6px 10px", fontSize: 11, fontWeight: 700, color: "#f87171", cursor: "pointer" }}>🏁 End</button>
                    <button onClick={() => togglePublic(comp)} title={comp.is_public !== false ? "Make Private" : "Make Public"} style={{ display: "inline-flex", alignItems: "center", gap: 5, background: "rgba(255,255,255,0.04)", border: `1px solid ${S.bdr}`, borderRadius: 8, padding: "6px 10px", fontSize: 11, fontWeight: 700, color: S.w4, cursor: "pointer" }}>
                      {comp.is_public !== false ? <EyeOff size={13} /> : <Eye size={13} />}
                      {comp.is_public !== false ? "Hide" : "Show"}
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
