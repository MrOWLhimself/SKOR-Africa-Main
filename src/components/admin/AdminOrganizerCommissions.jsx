import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { Pencil, Save, X, Plus, Percent, Info } from "lucide-react";

export default function AdminOrganizerCommissions() {
  const queryClient = useQueryClient();
  const [editingId, setEditingId] = useState(null);
  const [editForm, setEditForm] = useState({});
  const [showAdd, setShowAdd] = useState(false);
  const [addForm, setAddForm] = useState({ organizer_email: "", organizer_name: "", paystack_subaccount_code: "", custom_platform_percentage: "", notes: "" });
  const [defaultPct, setDefaultPct] = useState("");
  const [defaultFlat, setDefaultFlat] = useState("");
  const [editingDefault, setEditingDefault] = useState(false);

  const { data: commissions = [], isLoading } = useQuery({
    queryKey: ["organizer_commissions"],
    queryFn: () => skor.entities.OrganizerCommission.list(),
  });

  const { data: configs = [] } = useQuery({
    queryKey: ["platform_config"],
    queryFn: () => skor.entities.PlatformConfig.list(),
  });

  // Fetch platform users who have created tournaments (organizers)
  const { data: tournaments = [] } = useQuery({
    queryKey: ["all-tournaments-admin"],
    queryFn: () => skor.entities.Tournament.list("-created_date", 200),
  });

  const { data: allUsers = [] } = useQuery({
    queryKey: ["all-users-admin"],
    queryFn: () => skor.functions.invoke("adminGetUsers", {}).then(r => r.data?.users || []),
  });

  // Unique organizer emails from tournaments
  const organizerEmails = [...new Set(tournaments.map(t => t.created_by).filter(Boolean))];
  const organizerOptions = organizerEmails.map(email => {
    const user = allUsers.find(u => u.email === email);
    return { email, name: user?.full_name || email };
  });

  const defaultConfig = configs.find((c) => c.key === "default_platform_percentage");
  const flatFeeConfig = configs.find((c) => c.key === "default_platform_flat_fee");
  const displayDefault = defaultConfig?.value ?? "10";
  const displayFlatFee = flatFeeConfig?.value ?? "100";

  const saveMutation = useMutation({
    mutationFn: ({ id, data }) => skor.entities.OrganizerCommission.update(id, data),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ["organizer_commissions"] }); setEditingId(null); toast.success("Saved!"); },
    onError: (e) => toast.error(e?.message || "Save failed"),
  });

  const addMutation = useMutation({
    mutationFn: (data) => skor.entities.OrganizerCommission.create(data),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ["organizer_commissions"] }); setShowAdd(false); setAddForm({ organizer_email: "", organizer_name: "", paystack_subaccount_code: "", custom_platform_percentage: "", notes: "" }); toast.success("Organizer added!"); },
    onError: (e) => toast.error(e?.message || "Save failed"),
  });

  const deleteMutation = useMutation({
    mutationFn: (id) => skor.entities.OrganizerCommission.delete(id),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ["organizer_commissions"] }); toast.success("Removed!"); },
    onError: (e) => toast.error(e?.message || "Save failed"),
  });

  const saveDefaultMutation = useMutation({
    mutationFn: async ({ pct, flat }) => {
      const pctOp = defaultConfig
        ? skor.entities.PlatformConfig.update(defaultConfig.id, { value: String(pct) })
        : skor.entities.PlatformConfig.create({ key: "default_platform_percentage", value: String(pct) });
      const flatOp = flatFeeConfig
        ? skor.entities.PlatformConfig.update(flatFeeConfig.id, { value: String(flat) })
        : skor.entities.PlatformConfig.create({ key: "default_platform_flat_fee", value: String(flat) });
      return Promise.all([pctOp, flatOp]);
    },
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ["platform_config"] }); setEditingDefault(false); toast.success("Default fees saved!"); },
    onError: (e) => toast.error(e?.message || "Save failed"),
  });

  const startEdit = (c) => {
    setEditingId(c.id);
    setEditForm({
      organizer_name: c.organizer_name || "",
      paystack_subaccount_code: c.paystack_subaccount_code || "",
      custom_platform_percentage: c.custom_platform_percentage != null ? String(c.custom_platform_percentage) : "",
      notes: c.notes || "",
    });
  };

  const effectivePct = (c) => c.custom_platform_percentage != null ? c.custom_platform_percentage : Number(displayDefault);

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <p className="text-muted-foreground text-sm">
          Manage Paystack subaccounts and platform fees per organizer. Platform commission = <strong>Percentage% + ₦{displayFlatFee}</strong> flat fee.
        </p>
      </div>

      {/* Default Platform Percentage */}
      <div className="rounded-xl border border-border bg-card p-5 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Percent className="w-4 h-4 text-primary" />
            <h3 className="font-semibold">Default Platform Percentage</h3>
          </div>
          {!editingDefault ? (
            <Button size="sm" variant="outline" onClick={() => { setDefaultPct(displayDefault); setDefaultFlat(displayFlatFee); setEditingDefault(true); }}>
              <Pencil className="w-3.5 h-3.5 mr-1" /> Edit
            </Button>
          ) : (
            <div className="flex gap-2">
              <Button size="sm" onClick={() => saveDefaultMutation.mutate({ pct: defaultPct, flat: defaultFlat })} disabled={saveDefaultMutation.isPending}>
                <Save className="w-3.5 h-3.5 mr-1" /> Save
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setEditingDefault(false)}><X className="w-3.5 h-3.5" /></Button>
            </div>
          )}
        </div>
        {editingDefault ? (
          <div className="flex items-center gap-3 flex-wrap">
            <div className="flex items-center gap-2">
              <Input type="number" min={0} max={100} value={defaultPct} onChange={(e) => setDefaultPct(e.target.value)} className="w-24" />
              <span className="text-muted-foreground text-sm">%</span>
            </div>
            <span className="text-muted-foreground">+</span>
            <div className="flex items-center gap-2">
              <span className="text-muted-foreground text-sm">₦</span>
              <Input type="number" min={0} value={defaultFlat} onChange={(e) => setDefaultFlat(e.target.value)} className="w-28" />
              <span className="text-muted-foreground text-sm">flat fee</span>
            </div>
          </div>
        ) : (
          <p className="text-2xl font-heading text-primary">
            {displayDefault}% <span className="text-muted-foreground text-base font-body">+ ₦{displayFlatFee}</span>
          </p>
        )}
        <div className="flex items-start gap-2 text-xs text-muted-foreground bg-secondary/50 rounded-lg p-3">
          <Info className="w-3.5 h-3.5 mt-0.5 shrink-0 text-primary" />
          <span>Organizers without a custom percentage will use this default. The platform keeps this % of each payment plus ₦{displayFlatFee} flat. The rest goes to the organizer's Paystack subaccount.</span>
        </div>
      </div>

      {/* Organizers Table */}
      <div className="rounded-xl border border-border bg-card overflow-hidden">
        <div className="flex items-center justify-between p-4 border-b border-border">
          <h3 className="font-semibold">Organizers ({commissions.length})</h3>
          <Button size="sm" onClick={() => setShowAdd(true)} disabled={showAdd}>
            <Plus className="w-3.5 h-3.5 mr-1" /> Add Organizer
          </Button>
        </div>

        {/* Add Row */}
        {showAdd && (
          <div className="p-4 border-b border-border bg-secondary/30 space-y-3">
            <p className="text-sm font-medium text-primary">New Organizer</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <Select
                  value={addForm.organizer_email}
                  onValueChange={(val) => {
                    const opt = organizerOptions.find(o => o.email === val);
                    setAddForm({ ...addForm, organizer_email: val, organizer_name: opt?.name || "" });
                  }}
                >
                  <SelectTrigger className="bg-background">
                    <SelectValue placeholder="Select organizer from platform*" />
                  </SelectTrigger>
                  <SelectContent>
                    {organizerOptions.filter(o => !commissions.find(c => c.organizer_email === o.email)).map(o => (
                      <SelectItem key={o.email} value={o.email}>
                        <span className="font-medium">{o.name}</span>
                        {o.name !== o.email && <span className="text-muted-foreground ml-2 text-xs">{o.email}</span>}
                      </SelectItem>
                    ))}
                    {organizerOptions.filter(o => !commissions.find(c => c.organizer_email === o.email)).length === 0 && (
                      <div className="px-3 py-2 text-sm text-muted-foreground">All organizers already configured</div>
                    )}
                  </SelectContent>
                </Select>
              </div>
              <Input placeholder="Name (auto-filled)" value={addForm.organizer_name} onChange={(e) => setAddForm({ ...addForm, organizer_name: e.target.value })} />
              <Input placeholder="Subaccount Code (ACCT_...)" value={addForm.paystack_subaccount_code} onChange={(e) => setAddForm({ ...addForm, paystack_subaccount_code: e.target.value })} />
              <Input type="number" placeholder={`Custom % (default: ${displayDefault}%)`} value={addForm.custom_platform_percentage} onChange={(e) => setAddForm({ ...addForm, custom_platform_percentage: e.target.value })} />
              <Input placeholder="Notes" value={addForm.notes} onChange={(e) => setAddForm({ ...addForm, notes: e.target.value })} className="sm:col-span-2" />
            </div>
            <div className="flex gap-2">
              <Button size="sm" onClick={() => addMutation.mutate({ ...addForm, custom_platform_percentage: addForm.custom_platform_percentage !== "" ? Number(addForm.custom_platform_percentage) : null })} disabled={!addForm.organizer_email || addMutation.isPending}>
                <Save className="w-3.5 h-3.5 mr-1" /> Save
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setShowAdd(false)}><X className="w-3.5 h-3.5 mr-1" /> Cancel</Button>
            </div>
          </div>
        )}

        {isLoading ? (
          <div className="p-8 text-center text-muted-foreground text-sm">Loading...</div>
        ) : commissions.length === 0 && !showAdd ? (
          <div className="p-8 text-center text-muted-foreground text-sm">No organizers configured yet. Add one above.</div>
        ) : (
          <div className="divide-y divide-border">
            {commissions.map((c) => (
              <div key={c.id} className="p-4">
                {editingId === c.id ? (
                  <div className="space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <p className="text-xs text-muted-foreground mb-1">Email (read-only)</p>
                        <p className="text-sm font-medium">{c.organizer_email}</p>
                      </div>
                      <Input placeholder="Name" value={editForm.organizer_name} onChange={(e) => setEditForm({ ...editForm, organizer_name: e.target.value })} />
                      <Input placeholder="Subaccount Code (ACCT_...)" value={editForm.paystack_subaccount_code} onChange={(e) => setEditForm({ ...editForm, paystack_subaccount_code: e.target.value })} />
                      <div className="space-y-1">
                        <Input type="number" placeholder={`Custom % (default: ${displayDefault}%)`} value={editForm.custom_platform_percentage} onChange={(e) => setEditForm({ ...editForm, custom_platform_percentage: e.target.value })} />
                        <p className="text-xs text-muted-foreground">Leave blank to use default ({displayDefault}%)</p>
                      </div>
                      <Input placeholder="Notes" value={editForm.notes} onChange={(e) => setEditForm({ ...editForm, notes: e.target.value })} className="sm:col-span-2" />
                    </div>
                    <div className="flex gap-2">
                      <Button size="sm" onClick={() => saveMutation.mutate({ id: c.id, data: { ...editForm, custom_platform_percentage: editForm.custom_platform_percentage !== "" ? Number(editForm.custom_platform_percentage) : null } })} disabled={saveMutation.isPending}>
                        <Save className="w-3.5 h-3.5 mr-1" /> Save
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => setEditingId(null)}><X className="w-3.5 h-3.5 mr-1" /> Cancel</Button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-start justify-between gap-4">
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="font-medium truncate">{c.organizer_name || c.organizer_email}</p>
                        {c.organizer_name && <p className="text-xs text-muted-foreground">{c.organizer_email}</p>}
                      </div>
                      <div className="flex items-center gap-3 flex-wrap text-sm">
                        {c.paystack_subaccount_code ? (
                          <span className="bg-green-500/15 text-green-400 text-xs px-2 py-0.5 rounded-full font-mono">{c.paystack_subaccount_code}</span>
                        ) : (
                          <span className="bg-yellow-500/15 text-yellow-400 text-xs px-2 py-0.5 rounded-full">No subaccount</span>
                        )}
                        <span className="text-muted-foreground text-xs flex items-center gap-1">
                          Fee:
                          <strong className="text-foreground">
                            {effectivePct(c)}% + ₦{displayFlatFee}
                          </strong>
                          {c.custom_platform_percentage != null && (
                            <span className="bg-primary/15 text-primary text-xs px-1.5 py-0.5 rounded-full ml-1">custom</span>
                          )}
                        </span>
                      </div>
                      {c.notes && <p className="text-xs text-muted-foreground italic">{c.notes}</p>}
                    </div>
                    <div className="flex gap-1 shrink-0">
                      <Button size="icon" variant="ghost" className="h-8 w-8" onClick={() => startEdit(c)}>
                        <Pencil className="w-3.5 h-3.5" />
                      </Button>
                      <Button size="icon" variant="ghost" className="h-8 w-8 text-destructive hover:text-destructive" onClick={() => { if (confirm("Remove this organizer?")) deleteMutation.mutate(c.id); }}>
                        <X className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}