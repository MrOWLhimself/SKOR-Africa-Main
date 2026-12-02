import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";
import { useAuth } from "@/lib/AuthContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { TrendingUp, DollarSign, Building2 } from "lucide-react";
import { toast } from "sonner";

export default function EarningsDashboard() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [showBankForm, setShowBankForm] = useState(false);
  const [bankForm, setBankForm] = useState({
    account_holder_name: "",
    account_number: "",
    bank_code: "",
    account_type: "personal",
  });

  const { data: commission } = useQuery({
    queryKey: ["commission", user?.email],
    queryFn: () => skor.entities.OrganizerCommission.filter({ organizer_email: user?.email }),
    select: d => d?.[0],
    enabled: !!user?.email,
  });

  const linkBankMutation = useMutation({
    mutationFn: (data) => skor.functions.invoke("createPaystackSubaccount", data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["commission"] });
      setShowBankForm(false);
      toast.success("Bank account verified!");
    },
    onError: (err) => toast.error(err.message),
  });

  const handleLinkBank = async () => {
    if (!bankForm.account_holder_name || !bankForm.account_number || !bankForm.bank_code) {
      toast.error("Fill all fields");
      return;
    }
    linkBankMutation.mutate(bankForm);
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {[
          { label: "Total Revenue", value: `₦${(commission?.total_revenue || 0).toLocaleString()}`, icon: DollarSign, color: "text-green-400" },
          { label: "Your Earnings", value: `₦${(commission?.organizer_earnings || 0).toLocaleString()}`, icon: TrendingUp, color: "text-primary" },
          { label: "Bank Verified", value: commission?.bank_account_verified ? "✓" : "✗", icon: Building2, color: commission?.bank_account_verified ? "text-green-400" : "text-red-400" },
        ].map((stat, i) => (
          <div key={i} className="bg-card border border-border/50 p-4 rounded-xl">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs text-muted-foreground uppercase">{stat.label}</p>
                <p className="text-xl font-heading mt-1">{stat.value}</p>
              </div>
              <stat.icon className={`w-5 h-5 ${stat.color}`} />
            </div>
          </div>
        ))}
      </div>

      {commission?.bank_account_verified ? (
        <div className="bg-card border border-border/50 p-6 rounded-xl">
          <h3 className="font-heading text-lg mb-4">BANK ACCOUNT</h3>
          <div className="grid grid-cols-2 gap-4 text-sm">
            <div>
              <p className="text-muted-foreground">Account Holder</p>
              <p className="font-semibold">{commission.account_holder_name}</p>
            </div>
            <div>
              <p className="text-muted-foreground">Account Number</p>
              <p className="font-semibold">{commission.account_number}</p>
            </div>
            <div>
              <p className="text-muted-foreground">Bank</p>
              <p className="font-semibold">{commission.bank_name}</p>
            </div>
            <div>
              <p className="text-muted-foreground">Type</p>
              <p className="font-semibold capitalize">{commission.account_type}</p>
            </div>
          </div>
          {commission.last_payout_date && (
            <p className="text-xs text-muted-foreground mt-4">
              Last payout: {new Date(commission.last_payout_date).toLocaleDateString()} — ₦{commission.last_payout_amount?.toLocaleString()}
            </p>
          )}
        </div>
      ) : (
        <div className="bg-card border border-dashed border-border p-6 rounded-xl text-center">
          <Building2 className="w-8 h-8 text-muted-foreground mx-auto mb-2" />
          <p className="font-semibold mb-2">Connect Your Bank Account</p>
          <p className="text-sm text-muted-foreground mb-4">Verify your bank details to receive payouts</p>
          <Button onClick={() => setShowBankForm(true)} className="bg-primary text-primary-foreground">
            Link Bank Account
          </Button>
        </div>
      )}

      <Dialog open={showBankForm} onOpenChange={setShowBankForm}>
        <DialogContent className="bg-card border-border">
          <DialogHeader>
            <DialogTitle className="font-heading">Link Bank Account</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 mt-4">
            <Input placeholder="Account Holder Name" value={bankForm.account_holder_name} onChange={e => setBankForm(f => ({ ...f, account_holder_name: e.target.value }))} />
            <Input placeholder="Account Number" value={bankForm.account_number} onChange={e => setBankForm(f => ({ ...f, account_number: e.target.value }))} />
            <Input placeholder="Bank Code" value={bankForm.bank_code} onChange={e => setBankForm(f => ({ ...f, bank_code: e.target.value }))} />
            <select value={bankForm.account_type} onChange={e => setBankForm(f => ({ ...f, account_type: e.target.value }))} className="w-full px-3 py-2 rounded-md bg-secondary">
              <option value="personal">Personal</option>
              <option value="business">Business</option>
            </select>
            <Button onClick={handleLinkBank} disabled={linkBankMutation.isPending} className="w-full bg-primary text-primary-foreground">
              {linkBankMutation.isPending ? "Verifying..." : "Verify Account"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}