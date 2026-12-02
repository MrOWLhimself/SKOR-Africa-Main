import React, { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";
import { useAuth } from "@/lib/AuthContext";
import {
  Wallet as WalletIcon, CreditCard, Download, TrendingUp,
  ArrowUpRight, ArrowDownLeft, Clock, CheckCircle2, XCircle,
  ChevronDown, ChevronUp
} from "lucide-react";
import { toast } from "sonner";

const safe = (p, fallback = []) => p.catch(() => fallback);
const money = (v, currency, locale = "en") => {
  if (!currency) return new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(Number(v || 0));
  try { return new Intl.NumberFormat(locale, { style: "currency", currency, maximumFractionDigits: 2 }).format(Number(v || 0)); }
  catch { return `${currency} ${new Intl.NumberFormat(locale).format(Number(v || 0))}`; }
};
const fmtDate = (d) => {
  if (!d) return "—";
  return new Date(d).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
};

const S = {
  bg: "#0D1117", surf: "#161B22", surf2: "#1C2128",
  bdr: "rgba(255,255,255,0.07)", bdr2: "rgba(255,255,255,0.14)",
  ac: "#BFFE00", acd: "rgba(191,254,0,0.08)", acb: "rgba(191,254,0,0.25)",
  w6: "rgba(255,255,255,0.6)", w4: "rgba(255,255,255,0.4)", w3: "rgba(255,255,255,0.25)",
  green: "#4CAF50", red: "#E53935", orange: "#FF9800",
};

function StatCard({ icon, label, value, sub, color }) {
  return (
    <div style={{ background: S.surf, border: `1px solid ${S.bdr}`, borderRadius: 16, padding: 16 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10 }}>
        <span style={{ color: color || S.ac }}>{icon}</span>
        <p style={{ fontSize: 10, fontWeight: 800, letterSpacing: "0.1em", textTransform: "uppercase", color: S.w3 }}>{label}</p>
      </div>
      <p style={{ fontFamily: "Bebas Neue, sans-serif", fontSize: 28, color: "#fff", lineHeight: 1 }}>{value}</p>
      {sub && <p style={{ fontSize: 11, color: S.w4, marginTop: 4 }}>{sub}</p>}
    </div>
  );
}

function StatusBadge({ status }) {
  const cfg = {
    Success: { bg: "rgba(76,175,80,0.15)", color: S.green, icon: <CheckCircle2 size={10} /> },
    Pending: { bg: "rgba(255,152,0,0.15)", color: S.orange, icon: <Clock size={10} /> },
    Failed: { bg: "rgba(229,57,53,0.15)", color: S.red, icon: <XCircle size={10} /> },
  }[status] || { bg: S.surf2, color: S.w4, icon: null };

  return (
    <div style={{ display: "inline-flex", alignItems: "center", gap: 4, background: cfg.bg, borderRadius: 999, padding: "3px 8px" }}>
      <span style={{ color: cfg.color }}>{cfg.icon}</span>
      <span style={{ fontSize: 10, fontWeight: 700, color: cfg.color }}>{status || "—"}</span>
    </div>
  );
}

export default function Wallet() {
  const { user } = useAuth();
  const email = user?.email;
  const [filter, setFilter] = useState("all"); // all | credit | debit
  const [paymentFilter, setPaymentFilter] = useState("all"); // all | Success | Pending | Failed
  const [showAllPayments, setShowAllPayments] = useState(false);
  const [showAllTx, setShowAllTx] = useState(false);

  const { data: payments = [], isLoading: loadingPay } = useQuery({
    queryKey: ["wallet-payments", email],
    queryFn: () => safe(skor.entities.PaymentRecord.filter({ payer_email: email }, "-created_date", 500), []),
    enabled: !!email,
  });

  const { data: transactions = [], isLoading: loadingTx } = useQuery({
    queryKey: ["wallet-transactions", email],
    queryFn: () => safe(skor.entities.WalletTransaction.filter({ owner_email: email }, "-created_date", 500), []),
    enabled: !!email,
  });

  const { data: earnings = [] } = useQuery({
    queryKey: ["wallet-earnings", email],
    queryFn: () => safe(skor.entities.OrganizerCommission.filter({ organizer_email: email }, "-created_date", 200), []),
    enabled: !!email,
  });

  const { data: teamRegistrations = [] } = useQuery({
    queryKey: ["wallet-team-regs", email],
    queryFn: () => safe(skor.entities.TeamRegistration.filter({ payer_email: email }, "-created_date", 200), []),
    enabled: !!email,
  });

  // Never add different currencies together. Group every ledger figure by stored currency.
  const groupTransactions = (rows, signed=false) => rows.reduce((a,tx)=>{const c=tx.currency||user?.currency_code||"Unspecified";const n=Number(tx.amount||0)*(signed&&tx.type==="debit"?-1:1);a[c]=(a[c]||0)+n;return a;},{});
  const balance = useMemo(() => groupTransactions(transactions,true), [transactions,user?.currency_code]);
  const totalEarned = useMemo(() => groupTransactions(transactions.filter(tx=>tx.type==="credit")), [transactions,user?.currency_code]);
  const totalSpent = useMemo(() => groupTransactions(transactions.filter(tx=>tx.type==="debit")), [transactions,user?.currency_code]);
  const successPayments = payments.filter(p => p.status === "Success");
  const totalPaymentVolume = useMemo(()=>successPayments.reduce((a,p)=>{const c=p.currency||user?.currency_code||"Unspecified";a[c]=(a[c]||0)+Number(p.amount||0);return a;},{}),[payments,user?.currency_code]);
  const moneyGroup=(g)=>Object.entries(g).map(([c,v])=>c==="Unspecified"?money(v,null):money(v,c,user?.locale||"en")).join(" · ")||"0";

  const pendingPayments = payments.filter(p => p.status === "Pending").length;

  const filteredPayments = paymentFilter === "all" ? payments : payments.filter(p => p.status === paymentFilter);
  const displayPayments = showAllPayments ? filteredPayments : filteredPayments.slice(0, 5);

  const filteredTx = filter === "all" ? transactions : transactions.filter(tx => tx.type === filter);
  const displayTx = showAllTx ? filteredTx : filteredTx.slice(0, 8);

  const exportLedger = () => {
    if (!transactions.length) { toast.error("No transactions to export"); return; }
    const headers = ["Date", "Type", "Currency", "Amount", "Description", "Reference", "Status"];
    const rows = transactions.map(tx => [
      fmtDate(tx.created_date),
      tx.type,
      tx.currency || user?.currency_code || "",
      Number(tx.amount || 0).toFixed(2),
      tx.description || tx.type,
      tx.reference || "—",
      tx.status || "—",
    ]);
    const csv = [headers, ...rows].map(r => r.join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `SkorAfrica_Wallet_${email}_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success("Ledger exported as CSV");
  };

  const isLoading = loadingPay || loadingTx;

  return (
    <div style={{ minHeight: "100vh", background: S.bg, color: "#fff", paddingBottom: 60 }}>
      {/* Header */}
      <div style={{ padding: "20px 16px 0", maxWidth: 700, margin: "0 auto" }}>
        <p style={{ fontSize: 11, fontWeight: 800, letterSpacing: "0.15em", color: S.w3, textTransform: "uppercase" }}>Skôr Africa</p>
        <h1 style={{ fontFamily: "Bebas Neue, sans-serif", fontSize: 36, letterSpacing: 3, color: "#fff", marginBottom: 4 }}>
          {"PAYMENT & WALLET"}
        </h1>
        <p style={{ fontSize: 13, color: S.w4 }}>Track payments, earnings and transaction history.</p>
      </div>

      <div style={{ maxWidth: 700, margin: "0 auto", padding: "16px" }}>

        {/* Balance hero */}
        <div style={{
          background: `linear-gradient(135deg, ${S.surf} 0%, #1C2128 100%)`,
          border: `1px solid ${S.bdr2}`, borderRadius: 20, padding: 24, marginBottom: 16,
          position: "relative", overflow: "hidden"
        }}>
          <div style={{ position: "absolute", top: 0, right: 0, width: 120, height: 120, borderRadius: "50%", background: S.acd, transform: "translate(30%, -30%)" }} />
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
            <div>
              <p style={{ fontSize: 11, fontWeight: 800, letterSpacing: "0.12em", color: S.w3, textTransform: "uppercase", marginBottom: 6 }}>Wallet Balance</p>
              <p style={{ fontFamily: "Bebas Neue, sans-serif", fontSize: 44, color: S.ac, lineHeight: 1 }}>
                {isLoading ? "—" : moneyGroup(balance)}
              </p>
              <p style={{ fontSize: 12, color: S.w4, marginTop: 6 }}>{email}</p>
            </div>
            <div style={{ width: 50, height: 50, borderRadius: 14, background: S.acd, border: `1px solid ${S.acb}`, display: "flex", alignItems: "center", justifyContent: "center" }}>
              <WalletIcon size={22} color={S.ac} />
            </div>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginTop: 20, paddingTop: 16, borderTop: `1px solid ${S.bdr}` }}>
            <div>
              <p style={{ fontSize: 10, fontWeight: 700, letterSpacing: "0.1em", color: S.w3, textTransform: "uppercase" }}>Total Credited</p>
              <p style={{ fontFamily: "Bebas Neue, sans-serif", fontSize: 20, color: S.green }}>{moneyGroup(totalEarned)}</p>
            </div>
            <div>
              <p style={{ fontSize: 10, fontWeight: 700, letterSpacing: "0.1em", color: S.w3, textTransform: "uppercase" }}>Total Debited</p>
              <p style={{ fontFamily: "Bebas Neue, sans-serif", fontSize: 20, color: S.red }}>{moneyGroup(totalSpent)}</p>
            </div>
          </div>
        </div>

        {/* Stats grid */}
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 16 }}>
          <StatCard icon={<CreditCard size={16} />} label="Successful Payments" value={successPayments.length} sub={`${pendingPayments} pending`} />
          <StatCard icon={<TrendingUp size={16} />} label="Payment Volume" value={money(totalPaymentVolume)} sub="Across all tournaments" />
        </div>

        {/* Export button */}
        <button onClick={exportLedger} style={{
          width: "100%", background: S.surf, border: `1px solid ${S.bdr}`, borderRadius: 12,
          padding: "12px 16px", cursor: "pointer", display: "flex", alignItems: "center",
          justifyContent: "center", gap: 8, fontSize: 13, fontWeight: 700, color: S.w6,
          marginBottom: 20
        }}>
          <Download size={16} /> Export Full Ledger as CSV
        </button>

        {/* Wallet Transactions */}
        <div style={{ background: S.surf, border: `1px solid ${S.bdr}`, borderRadius: 16, overflow: "hidden", marginBottom: 16 }}>
          <div style={{ padding: "14px 16px", borderBottom: `1px solid ${S.bdr}`, display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <p style={{ fontFamily: "Bebas Neue, sans-serif", fontSize: 18, letterSpacing: 1 }}>WALLET LEDGER</p>
            <div style={{ display: "flex", gap: 6 }}>
              {["all", "credit", "debit"].map(f => (
                <button key={f} onClick={() => setFilter(f)} style={{
                  background: filter === f ? S.acd : "transparent",
                  border: `1px solid ${filter === f ? S.acb : S.bdr}`,
                  borderRadius: 999, padding: "3px 10px", cursor: "pointer",
                  fontSize: 10, fontWeight: 700, color: filter === f ? S.ac : S.w4,
                  textTransform: "capitalize"
                }}>{f}</button>
              ))}
            </div>
          </div>

          {isLoading ? (
            <div style={{ padding: 24, textAlign: "center", color: S.w4 }}>Loading...</div>
          ) : displayTx.length === 0 ? (
            <div style={{ padding: 32, textAlign: "center", color: S.w4 }}>
              <WalletIcon size={32} style={{ margin: "0 auto 10px", opacity: 0.3 }} />
              <p>No transactions yet</p>
            </div>
          ) : (
            <>
              {displayTx.map((tx, i) => (
                <div key={tx.id || i} style={{
                  display: "flex", alignItems: "center", gap: 12,
                  padding: "12px 16px", borderBottom: `1px solid ${S.bdr}`
                }}>
                  <div style={{
                    width: 36, height: 36, borderRadius: "50%", flexShrink: 0,
                    background: tx.type === "credit" ? "rgba(76,175,80,0.12)" : "rgba(229,57,53,0.12)",
                    display: "flex", alignItems: "center", justifyContent: "center"
                  }}>
                    {tx.type === "credit"
                      ? <ArrowDownLeft size={16} color={S.green} />
                      : <ArrowUpRight size={16} color={S.red} />
                    }
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <p style={{ fontSize: 13, fontWeight: 600, color: "#fff", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {tx.description || (tx.type === "credit" ? "Credit" : "Debit")}
                    </p>
                    <p style={{ fontSize: 11, color: S.w4 }}>
                      {fmtDate(tx.created_date)} {tx.reference ? `· ${tx.reference}` : ""}
                    </p>
                  </div>
                  <p style={{ fontSize: 15, fontWeight: 700, flexShrink: 0, color: tx.type === "credit" ? S.green : S.red }}>
                    {tx.type === "credit" ? "+" : "-"}{money(tx.amount, tx.currency || user?.currency_code, user?.locale || "en")}
                  </p>
                </div>
              ))}

              {filteredTx.length > 8 && (
                <button onClick={() => setShowAllTx(v => !v)} style={{
                  width: "100%", background: "none", border: "none", padding: "12px",
                  cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center",
                  gap: 4, fontSize: 12, fontWeight: 700, color: S.w4
                }}>
                  {showAllTx ? <><ChevronUp size={14} /> Show less</> : <><ChevronDown size={14} /> Show all {filteredTx.length} transactions</>}
                </button>
              )}
            </>
          )}
        </div>

        {/* Team Registration Payments */}
        {teamRegistrations.filter(r => r.amount_paid > 0).length > 0 && (
          <div style={{ background: S.surf, border: `1px solid ${S.bdr}`, borderRadius: 16, overflow: "hidden", marginBottom: 16 }}>
            <div style={{ padding: "14px 16px", borderBottom: `1px solid ${S.bdr}` }}>
              <p style={{ fontFamily: "Bebas Neue, sans-serif", fontSize: 18, letterSpacing: 1 }}>TEAM REGISTRATIONS</p>
            </div>
            {teamRegistrations.filter(r => r.amount_paid > 0).map((r, i) => (
              <div key={r.id || i} style={{ display: "flex", alignItems: "center", gap: 12, padding: "12px 16px", borderBottom: `1px solid ${S.bdr}` }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <p style={{ fontSize: 13, fontWeight: 600, color: "#fff", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    Team Registration: {r.name || "Team"}
                  </p>
                  <p style={{ fontSize: 11, color: S.w4 }}>
                    {fmtDate(r.created_date)}{r.tournament_name ? ` · ${r.tournament_name}` : ""}
                  </p>
                </div>
                <div style={{ textAlign: "right", flexShrink: 0 }}>
                  <p style={{ fontSize: 14, fontWeight: 700, color: "#fff", marginBottom: 4 }}>{money(r.amount_paid)}</p>
                  <StatusBadge status={r.payment_status || r.registration_status || "Pending"} />
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Payment Records */}
        <div style={{ background: S.surf, border: `1px solid ${S.bdr}`, borderRadius: 16, overflow: "hidden" }}>
          <div style={{ padding: "14px 16px", borderBottom: `1px solid ${S.bdr}`, display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <p style={{ fontFamily: "Bebas Neue, sans-serif", fontSize: 18, letterSpacing: 1 }}>PAYMENT HISTORY</p>
            <div style={{ display: "flex", gap: 6 }}>
              {["all", "Success", "Pending", "Failed"].map(f => (
                <button key={f} onClick={() => setPaymentFilter(f)} style={{
                  background: paymentFilter === f ? S.acd : "transparent",
                  border: `1px solid ${paymentFilter === f ? S.acb : S.bdr}`,
                  borderRadius: 999, padding: "3px 9px", cursor: "pointer",
                  fontSize: 10, fontWeight: 700,
                  color: paymentFilter === f ? S.ac : S.w4,
                  textTransform: "capitalize"
                }}>{f}</button>
              ))}
            </div>
          </div>

          {displayPayments.length === 0 ? (
            <div style={{ padding: 32, textAlign: "center", color: S.w4 }}>
              <CreditCard size={32} style={{ margin: "0 auto 10px", opacity: 0.3 }} />
              <p>No payment records yet</p>
            </div>
          ) : (
            <>
              {displayPayments.map((p, i) => (
                <div key={p.id || i} style={{
                  display: "flex", alignItems: "center", gap: 12,
                  padding: "12px 16px", borderBottom: `1px solid ${S.bdr}`
                }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <p style={{ fontSize: 13, fontWeight: 600, color: "#fff", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {p.description || p.paystack_reference || "Team Registration Payment"}
                    </p>
                    <p style={{ fontSize: 11, color: S.w4 }}>
                      {fmtDate(p.created_date)} {p.tournament_name ? `· ${p.tournament_name}` : ""}
                    </p>
                  </div>
                  <div style={{ textAlign: "right", flexShrink: 0 }}>
                    <p style={{ fontSize: 14, fontWeight: 700, color: "#fff", marginBottom: 4 }}>{money(p.amount, p.currency || user?.currency_code, user?.locale || "en")}</p>
                    <StatusBadge status={p.status} />
                  </div>
                </div>
              ))}

              {filteredPayments.length > 5 && (
                <button onClick={() => setShowAllPayments(v => !v)} style={{
                  width: "100%", background: "none", border: "none", padding: "12px",
                  cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center",
                  gap: 4, fontSize: 12, fontWeight: 700, color: S.w4
                }}>
                  {showAllPayments ? <><ChevronUp size={14} /> Show less</> : <><ChevronDown size={14} /> Show all {filteredPayments.length} payments</>}
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}