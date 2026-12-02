import React, { useState, useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";
import { useAuth } from "@/lib/AuthContext";
import { toast } from "sonner";
import { validateProductionSubdomain, RESERVED_SUBDOMAINS } from "@/lib/subdomainEngine";
import { Trophy, Shield, Edit2, Copy, ExternalLink, AlertCircle, CheckCircle2, Info } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

const safe = (p, f = []) => p.catch(() => f);

export default function AdminSubdomains() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [editingId, setEditingId] = useState(null);
  const [editingType, setEditingType] = useState(null);
  const [editValue, setEditValue] = useState("");
  const [editError, setEditError] = useState("");
  const [tab, setTab] = useState("competitions");

  // ALL HOOKS MUST BE CALLED BEFORE ANY EARLY RETURN
  const { data: competitions = [], isLoading: loadingC } = useQuery({
    queryKey: ["admin-subdomains-competitions"],
    queryFn: () => safe(skor.entities.Competition.list("-created_date", 500), []),
    enabled: user?.role === "admin" || user?.email === "toyosolaamuludun@gmail.com",
  });

  const { data: clubs = [], isLoading: loadingCl } = useQuery({
    queryKey: ["admin-subdomains-clubs"],
    queryFn: () => safe(skor.entities.Club.list("-created_date", 500), []),
    enabled: user?.role === "admin" || user?.email === "toyosolaamuludun@gmail.com",
  });

  const { data: clubSettings = [] } = useQuery({
    queryKey: ["admin-subdomains-club-settings"],
    queryFn: () => safe(skor.entities.ClubSiteSetting.list("-created_date", 500), []),
    enabled: user?.role === "admin" || user?.email === "toyosolaamuludun@gmail.com",
  });

  const subdomainIndex = useMemo(() => {
    const map = new Map();
    competitions.forEach(c => {
      const s = c.subdomain || c.slug;
      if (s) map.set(s, [...(map.get(s) || []), { type: "competition", id: c.id, name: c.name }]);
    });
    clubs.forEach(cl => {
      const setting = clubSettings.find(s => s.club_id === cl.id);
      const s = setting?.subdomain || cl.slug;
      if (s) map.set(s, [...(map.get(s) || []), { type: "club", id: cl.id, name: cl.name }]);
    });
    return map;
  }, [competitions, clubs, clubSettings]);

  const conflicts = useMemo(() =>
    [...subdomainIndex.entries()].filter(([, owners]) => owners.length > 1),
    [subdomainIndex]);

  // Early return AFTER all hooks
  if (user?.role !== "admin" && user?.email !== "toyosolaamuludun@gmail.com") {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <p className="text-muted-foreground">Admin access required.</p>
      </div>
    );
  }

  const updateSubdomain = async () => {
    const error = validateProductionSubdomain(editValue.trim());
    if (error) { setEditError(error); return; }

    const existing = subdomainIndex.get(editValue.trim());
    if (existing && !existing.every(e => e.id === editingId)) {
      setEditError("This subdomain is already taken.");
      return;
    }

    try {
      if (editingType === "competition") {
        await skor.entities.Competition.update(editingId, { subdomain: editValue.trim(), slug: editValue.trim() });
        qc.invalidateQueries({ queryKey: ["admin-subdomains-competitions"] });
      } else {
        const setting = clubSettings.find(s => s.club_id === editingId);
        if (setting) {
          await skor.entities.ClubSiteSetting.update(setting.id, { subdomain: editValue.trim() });
        } else {
          await skor.entities.ClubSiteSetting.create({ club_id: editingId, subdomain: editValue.trim(), is_published: true });
        }
        qc.invalidateQueries({ queryKey: ["admin-subdomains-club-settings"] });
      }
      toast.success("Subdomain updated!");
      setEditingId(null);
      setEditValue("");
      setEditError("");
    } catch (e) { toast.error(e?.message || "Update failed"); }
  };

  const startEdit = (id, type, current) => {
    setEditingId(id);
    setEditingType(type);
    setEditValue(current || "");
    setEditError("");
  };

  const copy = (text) => { navigator.clipboard.writeText(text); toast.success("Copied!"); };

  const subRow = (item, type, subdomain) => {
    const isConflict = (subdomainIndex.get(subdomain)?.length || 0) > 1;
    const validErr = subdomain ? validateProductionSubdomain(subdomain) : "No subdomain set";
    const isValid = subdomain && !validErr;
    const isEditing = editingId === item.id && editingType === type;

    return (
      <div key={item.id} className="flex items-center gap-3 p-4 border-b border-border/50 last:border-b-0">
        <div className="flex-1 min-w-0">
          <p className="font-semibold text-sm truncate">{item.name}</p>
          {isEditing ? (
            <div className="mt-2 flex gap-2 items-start">
              <div className="flex-1">
                <input
                  value={editValue}
                  onChange={e => { setEditValue(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "")); setEditError(""); }}
                  className="w-full bg-secondary border border-border rounded-lg px-3 py-1.5 text-sm font-mono"
                  placeholder="subdomain-slug"
                />
                {editError && <p className="text-xs text-red-400 mt-1">{editError}</p>}
                <p className="text-xs text-muted-foreground mt-1">Preview: {editValue || "..."}.skor.africa</p>
              </div>
              <Button size="sm" onClick={updateSubdomain} className="bg-primary text-primary-foreground shrink-0">Save</Button>
              <Button size="sm" variant="outline" onClick={() => setEditingId(null)} className="shrink-0">Cancel</Button>
            </div>
          ) : (
            <div className="flex items-center gap-2 mt-1">
              {subdomain ? (
                <>
                  <code className="text-xs text-primary font-mono bg-primary/10 px-2 py-0.5 rounded">{subdomain}.skor.africa</code>
                  {isConflict && <Badge variant="destructive" className="text-[10px]">CONFLICT</Badge>}
                  {!isValid && !isConflict && <Badge variant="outline" className="text-[10px] text-yellow-400 border-yellow-500/40">INVALID</Badge>}
                  {isValid && !isConflict && <CheckCircle2 className="w-3 h-3 text-green-500" />}
                </>
              ) : (
                <span className="text-xs text-muted-foreground italic">No subdomain set</span>
              )}
            </div>
          )}
        </div>
        {!isEditing && (
          <div className="flex gap-1 shrink-0">
            <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => startEdit(item.id, type, subdomain)} title="Edit"><Edit2 className="w-3.5 h-3.5" /></Button>
            {subdomain && (
              <>
                <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => copy(`https://${subdomain}.skor.africa`)} title="Copy URL"><Copy className="w-3.5 h-3.5" /></Button>
                <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => window.open(`https://${subdomain}.skor.africa`, "_blank")} title="Visit"><ExternalLink className="w-3.5 h-3.5" /></Button>
              </>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="max-w-4xl mx-auto px-4 py-8 space-y-6">
      <div>
        <p className="text-xs font-bold uppercase tracking-widest text-primary mb-1">Admin Panel</p>
        <h1 className="font-heading text-4xl">Subdomain Manager</h1>
        <p className="text-muted-foreground text-sm mt-1">Manage Competition and Club microsites at *.skor.africa</p>
      </div>

      {/* DNS Setup Note */}
      <Card className="border-primary/30 bg-primary/5">
        <CardContent className="p-5">
          <div className="flex gap-3">
            <Info className="w-5 h-5 text-primary shrink-0 mt-0.5" />
            <div>
              <p className="font-bold text-sm text-primary mb-2">Wildcard DNS Setup Required</p>
              <p className="text-sm text-muted-foreground mb-3">Add this single DNS record once — all competition and club microsites will work automatically. Do not point a wildcard CNAME back to itself if your DNS provider reports Error 1001; point it to the canonical hosting target provided by legacy SDK/Vercel/your host:</p>
              <div className="bg-black/40 rounded-lg p-3 font-mono text-xs space-y-1">
                <p className="text-green-400">Type: CNAME</p>
                <p className="text-green-400">Name: *</p>
                <p className="text-green-400">Target: your legacy SDK/Vercel canonical host</p>
              </div>
              <p className="text-xs text-muted-foreground mt-2">No DNS record needs to be created per club or competition. The wildcard handles everything.</p>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Conflicts Alert */}
      {conflicts.length > 0 && (
        <Card className="border-red-500/30 bg-red-500/5">
          <CardContent className="p-4">
            <div className="flex gap-2 items-start">
              <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold text-sm text-red-400 mb-1">{conflicts.length} Conflict{conflicts.length > 1 ? "s" : ""} Detected</p>
                {conflicts.map(([sub, owners]) => (
                  <p key={sub} className="text-xs text-muted-foreground">
                    <code className="text-red-300">{sub}</code> — used by: {owners.map(o => o.name).join(", ")}
                  </p>
                ))}
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Stats */}
      <div className="grid grid-cols-3 gap-4">
        {[
          { label: "Competitions", value: competitions.filter(c => c.subdomain || c.slug).length, icon: Trophy, total: competitions.length },
          { label: "Clubs", value: clubSettings.filter(s => s.subdomain).length, icon: Shield, total: clubs.length },
          { label: "Conflicts", value: conflicts.length, icon: AlertCircle },
        ].map(({ label, value, icon: Icon, total }) => (
          <Card key={label}>
            <CardContent className="p-4 text-center">
              <Icon className="w-5 h-5 text-primary mx-auto mb-2" />
              <p className="font-heading text-3xl">{value}{total !== undefined ? <span className="text-muted-foreground text-lg">/{total}</span> : ""}</p>
              <p className="text-xs text-muted-foreground mt-1">{label}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Tabs */}
      <div className="flex gap-1 border-b border-border">
        {[["competitions","Competitions"], ["clubs","Clubs"], ["reserved","Reserved Words"]].map(([key, label]) => (
          <button key={key} onClick={() => setTab(key)} className={`px-4 py-2.5 text-sm font-semibold border-b-2 transition-colors ${tab === key ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"}`}>
            {label}
          </button>
        ))}
      </div>

      {tab === "competitions" && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="font-heading flex items-center gap-2"><Trophy className="w-5 h-5 text-primary" /> Competition Microsites</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            {loadingC ? (
              <div className="p-8 text-center text-muted-foreground">Loading...</div>
            ) : competitions.length === 0 ? (
              <div className="p-8 text-center text-muted-foreground">No competitions yet.</div>
            ) : competitions.map(c => subRow(c, "competition", c.subdomain || c.slug))}
          </CardContent>
        </Card>
      )}

      {tab === "clubs" && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="font-heading flex items-center gap-2"><Shield className="w-5 h-5 text-primary" /> Club Microsites</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            {loadingCl ? (
              <div className="p-8 text-center text-muted-foreground">Loading...</div>
            ) : clubs.length === 0 ? (
              <div className="p-8 text-center text-muted-foreground">No clubs yet.</div>
            ) : clubs.map(cl => {
              const setting = clubSettings.find(s => s.club_id === cl.id);
              return subRow(cl, "club", setting?.subdomain || cl.slug);
            })}
          </CardContent>
        </Card>
      )}

      {tab === "reserved" && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="font-heading">Reserved Words</CardTitle>
            <p className="text-sm text-muted-foreground">These words cannot be used as subdomains.</p>
          </CardHeader>
          <CardContent>
            <div className="flex flex-wrap gap-2">
              {[...RESERVED_SUBDOMAINS].sort().map(word => (
                <code key={word} className="text-xs bg-secondary px-2 py-1 rounded border border-border">{word}</code>
              ))}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}