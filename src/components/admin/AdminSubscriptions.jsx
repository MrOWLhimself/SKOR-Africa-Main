import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Search, Plus, CheckCircle, XCircle } from "lucide-react";
import { toast } from "sonner";

const STATUS_BADGE = {
  active: "bg-green-500/20 text-green-400",
  expired: "bg-secondary text-muted-foreground",
  cancelled: "bg-destructive/20 text-destructive",
  trial: "bg-yellow-500/20 text-yellow-400",
  Active: "bg-green-500/20 text-green-400",
  Expired: "bg-secondary text-muted-foreground",
  Cancelled: "bg-destructive/20 text-destructive",
  Trial: "bg-yellow-500/20 text-yellow-400",
};

const PLAN_OPTIONS = ["Starter", "Pro", "Elite", "Custom"];
const CYCLE_OPTIONS = ["Monthly", "Quarterly", "Annual", "Lifetime"];

export default function AdminSubscriptions() {
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({ user_email: "", plan: "Starter", billing_cycle: "Monthly", starts_at: "", expires_at: "", notes: "" });

  const { data: subs = [], isLoading } = useQuery({
    queryKey: ["admin-subscriptions"],
    queryFn: () => skor.entities.OrganizerSubscription.list("-created_date", 500),
  });

  const filtered = subs.filter(s => {
    const matchSearch = (s.user_email || s.organizer_email || "").toLowerCase().includes(search.toLowerCase());
    const matchStatus = statusFilter === "All" || String(s.status).toLowerCase() === statusFilter.toLowerCase();
    return matchSearch && matchStatus;
  });

  const approveSub = useMutation({
    mutationFn: (sub) => {
      const starts = new Date().toISOString().split("T")[0];
      const expires = String(sub.billing_cycle).toLowerCase() === "annual"
        ? new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString().split("T")[0]
        : new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().split("T")[0];
      return skor.entities.OrganizerSubscription.update(sub.id, {
        status: "active",
        starts_at: sub.starts_at || starts,
        expires_at: sub.expires_at || expires,
      });
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["admin-subscriptions"] }); toast.success("Subscription activated"); },
    onError: (e) => toast.error(e?.message || "Could not activate"),
  });

  const cancelSub = useMutation({
    mutationFn: (id) => skor.entities.OrganizerSubscription.update(id, { status: "cancelled" }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["admin-subscriptions"] }); toast.success("Subscription cancelled"); },
    onError: (e) => toast.error(e?.message || "Could not cancel"),
  });

  const createSub = useMutation({
    mutationFn: () => {
      const starts = form.starts_at || new Date().toISOString().split("T")[0];
      const expires = form.expires_at || (form.billing_cycle === "Annual"
        ? new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString().split("T")[0]
        : new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().split("T")[0]);
      return skor.entities.OrganizerSubscription.create({
        ...form,
        organizer_email: form.user_email,
        plan_code: form.plan.toLowerCase(),
        billing_cycle: form.billing_cycle.toLowerCase(),
        status: "active",
        starts_at: starts,
        expires_at: expires,
      });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin-subscriptions"] });
      toast.success("Subscription created and activated!");
      setCreating(false);
      setForm({ user_email: "", plan: "Starter", billing_cycle: "Monthly", starts_at: "", expires_at: "", notes: "" });
    },
    onError: (e) => toast.error(e?.message || "Could not create the subscription"),
  });

  const activeSubs = subs.filter(s => String(s.status).toLowerCase() === "active").length;
  const totalRevenue = subs.filter(s => String(s.status).toLowerCase() === "active").reduce((sum, s) => sum + (s.amount_paid || 0), 0);

  return (
    <div className="space-y-6">
      {/* Summary */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: "Active Subscriptions", value: activeSubs, color: "text-green-400" },
          { label: "Pending Activation", value: subs.filter(s => String(s.status).toLowerCase() === "trial").length, color: "text-yellow-400" },
          { label: "Total Subscriptions", value: subs.length, color: "text-primary" },
          { label: "Revenue", value: `₦${totalRevenue.toLocaleString()}`, color: "text-blue-400" },
        ].map(({ label, value, color }) => (
          <div key={label} className="p-4 rounded-xl bg-card border border-border/50">
            <p className="text-xs text-muted-foreground mb-1">{label}</p>
            <p className={`font-heading text-2xl ${color}`}>{value}</p>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap gap-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search by email..." className="pl-9 bg-secondary" />
        </div>
        <div className="flex gap-2 flex-wrap items-center">
          {["All", "Active", "Trial", "Expired", "Cancelled"].map(s => (
            <button key={s} onClick={() => setStatusFilter(s)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${statusFilter === s ? "bg-primary text-primary-foreground" : "bg-secondary text-muted-foreground hover:text-foreground"}`}
            >{s}</button>
          ))}
          <Button size="sm" className="bg-primary text-primary-foreground gap-1 ml-2" onClick={() => setCreating(true)}>
            <Plus className="w-3 h-3" /> New
          </Button>
        </div>
      </div>

      <div className="rounded-xl border border-border/50 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-secondary/60">
              <tr>
                <th className="text-left px-4 py-3 font-medium text-muted-foreground">Email</th>
                <th className="text-left px-4 py-3 font-medium text-muted-foreground">Plan</th>
                <th className="text-left px-4 py-3 font-medium text-muted-foreground">Cycle</th>
                <th className="text-left px-4 py-3 font-medium text-muted-foreground">Expires</th>
                <th className="text-left px-4 py-3 font-medium text-muted-foreground">Status</th>
                <th className="text-right px-4 py-3 font-medium text-muted-foreground">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/30">
              {isLoading ? (
                <tr><td colSpan={6} className="text-center py-10 text-muted-foreground">Loading...</td></tr>
              ) : filtered.length === 0 ? (
                <tr><td colSpan={6} className="text-center py-10 text-muted-foreground">No subscriptions found.</td></tr>
              ) : filtered.map(s => (
                <tr key={s.id} className="hover:bg-secondary/20 transition-colors">
                  <td className="px-4 py-3 text-sm font-medium">{s.user_email || s.organizer_email}</td>
                  <td className="px-4 py-3">
                    <span className="text-xs px-2 py-0.5 rounded-full font-bold"
                      style={{ background: "rgba(191,254,0,0.1)", color: "#BFFE00" }}>{s.plan}</span>
                  </td>
                  <td className="px-4 py-3 text-xs text-muted-foreground">{s.billing_cycle}</td>
                  <td className="px-4 py-3 text-xs text-muted-foreground">
                    {s.expires_at ? new Date(s.expires_at).toLocaleDateString() : "—"}
                  </td>
                  <td className="px-4 py-3">
                    <Badge className={`${STATUS_BADGE[s.status] || ""} text-xs`}>{s.status}</Badge>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="flex items-center justify-end gap-1">
                      {String(s.status).toLowerCase() !== "active" && (
                        <Button size="sm" variant="ghost" className="h-7 text-xs text-green-400 hover:text-green-300 gap-1"
                          onClick={() => approveSub.mutate(s)}>
                          <CheckCircle className="w-3 h-3" /> Activate
                        </Button>
                      )}
                      {String(s.status).toLowerCase() === "active" && (
                        <Button size="sm" variant="ghost" className="h-7 text-xs text-destructive hover:text-destructive/80 gap-1"
                          onClick={() => { if (confirm("Cancel this subscription?")) cancelSub.mutate(s.id); }}>
                          <XCircle className="w-3 h-3" /> Cancel
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create Dialog */}
      <Dialog open={creating} onOpenChange={() => setCreating(false)}>
        <DialogContent className="sm:max-w-md bg-card border-border">
          <DialogHeader><DialogTitle className="font-heading text-xl">New Subscription</DialogTitle></DialogHeader>
          <div className="space-y-4 py-2">
            <div>
              <Label className="text-xs text-muted-foreground">Organizer Email *</Label>
              <Input value={form.user_email} onChange={e => setForm(f => ({ ...f, user_email: e.target.value }))}
                placeholder="organizer@email.com" className="bg-secondary mt-1" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs text-muted-foreground">Plan</Label>
                <Select value={form.plan} onValueChange={v => setForm(f => ({ ...f, plan: v }))}>
                  <SelectTrigger className="bg-secondary mt-1"><SelectValue /></SelectTrigger>
                  <SelectContent>{PLAN_OPTIONS.map(p => <SelectItem key={p} value={p}>{p}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div>
                <Label className="text-xs text-muted-foreground">Billing Cycle</Label>
                <Select value={form.billing_cycle} onValueChange={v => setForm(f => ({ ...f, billing_cycle: v }))}>
                  <SelectTrigger className="bg-secondary mt-1"><SelectValue /></SelectTrigger>
                  <SelectContent>{CYCLE_OPTIONS.map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs text-muted-foreground">Start Date</Label>
                <Input type="date" value={form.starts_at} onChange={e => setForm(f => ({ ...f, starts_at: e.target.value }))} className="bg-secondary mt-1" />
              </div>
              <div>
                <Label className="text-xs text-muted-foreground">Expiry Date</Label>
                <Input type="date" value={form.expires_at} onChange={e => setForm(f => ({ ...f, expires_at: e.target.value }))} className="bg-secondary mt-1" />
              </div>
            </div>
            <div>
              <Label className="text-xs text-muted-foreground">Notes</Label>
              <Input value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))}
                placeholder="Optional notes..." className="bg-secondary mt-1" />
            </div>
            <div className="flex gap-2 pt-1">
              <Button variant="outline" className="flex-1" onClick={() => setCreating(false)}>Cancel</Button>
              <Button className="flex-1 bg-primary text-primary-foreground" onClick={() => createSub.mutate()}
                disabled={!form.user_email.trim() || createSub.isPending}>
                {createSub.isPending ? "Creating..." : "Create & Activate"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
