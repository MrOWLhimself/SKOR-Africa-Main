import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Search, Download } from "lucide-react";
import { formatCurrency } from "@/lib/constants";

const STATUS_BADGE = {
  Pending: "bg-muted text-muted-foreground",
  Success: "bg-green-500/20 text-green-400",
  Failed: "bg-destructive/20 text-destructive",
};

export default function AdminPayments() {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");

  const { data: payments = [], isLoading } = useQuery({
    queryKey: ["admin-payments"],
    queryFn: () => skor.entities.PaymentRecord.list("-created_date", 500),
  });

  const { data: tournaments = [] } = useQuery({
    queryKey: ["admin-tournaments"],
    queryFn: () => skor.entities.Tournament.list("-created_date", 200),
  });

  const tournamentMap = Object.fromEntries(tournaments.map(t => [t.id, t.name]));
  const tournamentById = Object.fromEntries(tournaments.map(t => [t.id, t]));
  const currencyOf = (p) => p.currency || tournamentById[p.tournament_id]?.currency_code || null;
  const sumByCurrency = (rows, field) => rows.reduce((acc,p) => { const c=currencyOf(p)||"Unspecified"; acc[c]=(acc[c]||0)+Number(p[field]||0); return acc; }, {});
  const moneyLines = (groups) => Object.entries(groups).map(([c,v]) => c === "Unspecified" ? new Intl.NumberFormat().format(v) : formatCurrency(v,c)).join(" · ") || "0";

  const filtered = payments.filter(p => {
    const matchSearch = p.payer_email?.toLowerCase().includes(search.toLowerCase()) ||
      p.paystack_reference?.toLowerCase().includes(search.toLowerCase()) ||
      tournamentMap[p.tournament_id]?.toLowerCase().includes(search.toLowerCase());
    const matchStatus = statusFilter === "All" || p.status === statusFilter;
    return matchSearch && matchStatus;
  });

  const successRows = payments.filter(p => p.status === "Success");
  const pendingRows = payments.filter(p => p.status === "Pending");
  const totalRevenue = sumByCurrency(successRows, "amount");
  const platformFees = sumByCurrency(successRows, "platform_fee");
  const organizerAmount = sumByCurrency(successRows, "organizer_amount");
  const pendingAmount = sumByCurrency(pendingRows, "amount");

  const exportCSV = () => {
    const headers = ["Tournament", "Email", "Currency", "Amount", "Platform Fee", "Organizer Amount", "Reference", "Status", "Date"];
    const rows = filtered.map(p => [
      tournamentMap[p.tournament_id] || p.tournament_id,
      p.payer_email, currencyOf(p) || "", p.amount, p.platform_fee || 0, p.organizer_amount || 0,
      p.paystack_reference || "", p.status,
      p.created_date ? new Date(p.created_date).toLocaleDateString() : ""
    ]);
    const csv = [headers, ...rows].map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a"); a.href = url; a.download = "payments.csv"; a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: "Total Revenue", value: moneyLines(totalRevenue), color: "text-green-400" },
          { label: "Platform Fees", value: moneyLines(platformFees), color: "text-primary" },
          { label: "Organizer Payouts", value: moneyLines(organizerAmount), color: "text-blue-400" },
          { label: "Pending", value: moneyLines(pendingAmount), color: "text-orange-400" },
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
          <Input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search email, reference, tournament..." className="pl-9 bg-secondary" />
        </div>
        <div className="flex gap-2 items-center flex-wrap">
          {["All", "Success", "Pending", "Failed"].map(s => (
            <button key={s} onClick={() => setStatusFilter(s)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${statusFilter === s ? "bg-primary text-primary-foreground" : "bg-secondary text-muted-foreground hover:text-foreground"}`}
            >{s}</button>
          ))}
          <Button size="sm" variant="outline" onClick={exportCSV} className="gap-1 border-border ml-2">
            <Download className="w-3 h-3" /> CSV
          </Button>
        </div>
      </div>

      <div className="text-xs text-muted-foreground">{filtered.length} transactions</div>

      <div className="rounded-xl border border-border/50 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-secondary/60">
              <tr>
                <th className="text-left px-4 py-3 font-medium text-muted-foreground">Payer</th>
                <th className="text-left px-4 py-3 font-medium text-muted-foreground">Tournament</th>
                <th className="text-left px-4 py-3 font-medium text-muted-foreground">Amount</th>
                <th className="text-left px-4 py-3 font-medium text-muted-foreground">Platform Fee</th>
                <th className="text-left px-4 py-3 font-medium text-muted-foreground">Reference</th>
                <th className="text-left px-4 py-3 font-medium text-muted-foreground">Date</th>
                <th className="text-left px-4 py-3 font-medium text-muted-foreground">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/30">
              {isLoading ? (
                <tr><td colSpan={7} className="text-center py-10 text-muted-foreground">Loading...</td></tr>
              ) : filtered.length === 0 ? (
                <tr><td colSpan={7} className="text-center py-10 text-muted-foreground">No transactions found.</td></tr>
              ) : filtered.map(p => (
                <tr key={p.id} className="hover:bg-secondary/20 transition-colors">
                  <td className="px-4 py-3 text-sm">{p.payer_email}</td>
                  <td className="px-4 py-3 text-xs text-muted-foreground">{tournamentMap[p.tournament_id] || "—"}</td>
                  <td className="px-4 py-3 font-medium">{formatCurrency(p.amount, currencyOf(p))}</td>
                  <td className="px-4 py-3 text-xs text-muted-foreground">{p.platform_fee ? formatCurrency(p.platform_fee, currencyOf(p)) : "—"}</td>
                  <td className="px-4 py-3 text-xs text-muted-foreground font-mono">{p.paystack_reference || "—"}</td>
                  <td className="px-4 py-3 text-xs text-muted-foreground">
                    {p.created_date ? new Date(p.created_date).toLocaleDateString() : "—"}
                  </td>
                  <td className="px-4 py-3">
                    <Badge className={`${STATUS_BADGE[p.status] || ""} text-xs`}>{p.status}</Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}