import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";
import { SectionHeader, SettingsCard, SettingsRow, EditButton, BottomSheet } from "./SettingsSection";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CreditCard, AlertCircle, Check, Building2 } from "lucide-react";
import { toast } from "sonner";

export default function SettingsPayment({ tournamentId, organizer_name }) {
  const [activeSheet, setActiveSheet] = useState(null);
  const [showBankSheet, setShowBankSheet] = useState(false);
  const [bankForm, setBankForm] = useState({ bank: "", account: "", account_name: "" });
  const qc = useQueryClient();

  const { data: commission } = useQuery({
    queryKey: ["organizer-commission", organizer_name],
    queryFn: () => skor.entities.OrganizerCommission.filter({ organizer_name }).then(res => res?.[0]),
    enabled: !!organizer_name,
  });

  const { data: tournamentData } = useQuery({
    queryKey: ["tournament", tournamentId],
    queryFn: () => skor.entities.Tournament.filter({ id: tournamentId }).then(res => res?.[0]),
    enabled: !!tournamentId,
  });

  const updateCommission = useMutation({
    mutationFn: (data) => {
      if (commission?.id) {
        return skor.entities.OrganizerCommission.update(commission.id, data);
      } else {
        return skor.entities.OrganizerCommission.create({
          organizer_name,
          organizer_email: "",
          ...data,
        });
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["organizer-commission", organizer_name] });
      toast.success("Payment settings updated!");
      setActiveSheet(null);
    },
    onError: () => toast.error("Failed to update payment settings"),
  });

  const updateTournamentBank = useMutation({
    mutationFn: (data) => skor.entities.Tournament.update(tournamentId, data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["tournament", tournamentId] });
      toast.success("Bank details saved!");
      setShowBankSheet(false);
      setActiveSheet(null);
    },
    onError: (error) => toast.error(error?.message || "Failed to save bank details"),
  });

  const hasSubaccount = !!commission?.paystack_subaccount_code;
  const parseDetails = (value) => {
    if (!value) return null;
    if (typeof value === "object") return value;
    try { return JSON.parse(value); } catch { return null; }
  };
  const existingBank = parseDetails(tournamentData?.manual_payment_details || tournamentData?.bank_details);

  const handleSaveBankDetails = () => {
    if (!bankForm.bank || !bankForm.account) {
      toast.error("Please fill in bank name and account number");
      return;
    }
    updateTournamentBank.mutate({ bank_details: bankForm });
  };

  const handleConnectSubaccount = (code) => {
    if (!code.trim()) {
      toast.error("Please enter a valid subaccount code");
      return;
    }
    updateCommission.mutate({ paystack_subaccount_code: code });
  };

  const handleSaveManualBank = (details) => {
    updateTournamentBank.mutate({ manual_payment_details: details });
  };

  return (
    <div>
      <SectionHeader label="Payment Collection" />
      <SettingsCard>
        <SettingsRow
          icon={CreditCard}
          label="Mode 1: Paystack Online Payments"
          subtitle={hasSubaccount ? "Subaccount connected" : "Collect payments directly to your account"}
          action={<EditButton onClick={() => setActiveSheet("paystack")} />}
        />
        <SettingsRow
          icon={Building2}
          label="Mode 2: Manual Collection"
          subtitle="Manage payments and track receipts manually"
          action={<EditButton onClick={() => setActiveSheet("manual")} />}
        />
      </SettingsCard>

      {/* Paystack Mode Sheet */}
      <BottomSheet open={activeSheet === "paystack"} onClose={() => setActiveSheet(null)} title="Connect Bank Account">
        <PaystackConnectForm
          commission={commission}
          onSubmit={handleConnectSubaccount}
          isLoading={updateCommission.isPending}
        />
      </BottomSheet>

      {/* Manual Mode Sheet */}
       <BottomSheet open={activeSheet === "manual"} onClose={() => setActiveSheet(null)} title="Manual Payment Collection">
         <ManualPaymentForm
           existingDetails={existingBank}
           onSubmit={handleSaveManualBank}
           onCancel={() => setActiveSheet(null)}
           isLoading={updateTournamentBank.isPending}
         />
       </BottomSheet>
    </div>
  );
}

function PaystackConnectForm({ commission, onSubmit, isLoading }) {
  const [subaccountCode, setSubaccountCode] = useState(commission?.paystack_subaccount_code || "");

  const handleSubmit = () => {
    onSubmit(subaccountCode);
  };

  return (
    <div className="space-y-6">
      <div className="bg-green-500/10 border border-green-500/20 rounded-lg p-3 flex gap-3">
        <Check className="w-4 h-4 text-green-400 shrink-0 mt-0.5" />
        <div className="text-xs text-green-300 space-y-1">
          <p><strong>Status:</strong> READY TO ACTIVATE</p>
          <p>Add your Paystack subaccount to start collecting payments directly to your account.</p>
        </div>
      </div>

      <div>
        <p className="text-xs font-bold uppercase tracking-widest text-primary mb-3">Connect your Paystack account</p>
        <p className="text-xs text-muted-foreground mb-4">
          Before you can receive payments directly, you need to:
        </p>
        <ol className="text-xs text-muted-foreground space-y-2 mb-4 list-decimal list-inside">
          <li>Create a Paystack account (paystack.com)</li>
          <li>Set up your bank account in Paystack settings</li>
          <li>Create a subaccount in Paystack dashboard</li>
          <li>Copy your subaccount code and paste it below</li>
        </ol>
      </div>

      <div>
        <label className="text-xs font-bold uppercase tracking-widest text-primary mb-2 block">
          Paystack Subaccount Code
        </label>
        <Input
          value={subaccountCode}
          onChange={(e) => setSubaccountCode(e.target.value.toUpperCase().trim())}
          placeholder="e.g., ACCT_xxxxxxxxx"
          className="bg-secondary border-border mb-2"
        />
        <div className="flex items-start gap-2 p-3 rounded-lg bg-green-500/10 border border-green-500/20">
          <p className="text-xs text-green-300">
            <strong>Where to find it:</strong> Log in to Paystack dashboard → Subaccounts → Select your subaccount → Copy "Subaccount Code"
          </p>
        </div>
      </div>

      <div className="bg-secondary rounded-xl p-4 space-y-2">
        <p className="text-xs font-bold uppercase tracking-widest text-primary">What happens next</p>
        <ul className="text-xs text-muted-foreground space-y-1 list-disc list-inside">
          <li>Payments go directly to your Paystack account</li>
          <li>You keep all funds (Paystack charges their standard fees)</li>
          <li>No platform fee deduction</li>
          <li>Real-time settlement to your bank</li>
        </ul>
      </div>

      <div className="flex gap-2">
         <Button variant="outline" className="flex-1 border-border" onClick={() => window.open("https://paystack.com/docs/payments/split-payments/", "_blank", "noopener,noreferrer") }>
           Learn about Paystack
         </Button>
         <Button
           className="flex-1 bg-primary text-primary-foreground"
           onClick={handleSubmit}
           disabled={isLoading || !subaccountCode}
         >
           {isLoading ? "Saving..." : "Save Bank Account"}
         </Button>
       </div>
      </div>
      );
      }

function ManualPaymentForm({ existingDetails, onSubmit, onCancel, isLoading }) {
      const [form, setForm] = useState(existingDetails || {
      bank_name: "",
      account_number: "",
      account_name: "",
      whatsapp_contact: "",
      });

      const handleSave = () => {
      if (!form.bank_name || !form.account_number || !form.account_name) {
      toast.error("Please fill in all required fields");
      return;
      }
      onSubmit(form);
      };

      return (
      <div className="space-y-4">
      <div className="bg-blue-500/10 border border-blue-500/20 rounded-lg p-3 flex gap-3">
        <AlertCircle className="w-4 h-4 text-blue-400 shrink-0 mt-0.5" />
        <p className="text-xs text-blue-300">
          Teams will see these bank details during registration. You'll manually mark payments as received in the registrations dashboard.
        </p>
      </div>

      <div>
        <label className="text-xs font-bold uppercase tracking-widest text-primary mb-2 block">
          Bank Name *
        </label>
        <Input
          value={form.bank_name}
          onChange={(e) => setForm({ ...form, bank_name: e.target.value })}
          placeholder="e.g., First Bank, GTBank"
          className="bg-secondary border-border"
        />
      </div>

      <div>
        <label className="text-xs font-bold uppercase tracking-widest text-primary mb-2 block">
          Account Number *
        </label>
        <Input
          value={form.account_number}
          onChange={(e) => setForm({ ...form, account_number: e.target.value })}
          placeholder="e.g., 1234567890"
          className="bg-secondary border-border"
        />
      </div>

      <div>
        <label className="text-xs font-bold uppercase tracking-widest text-primary mb-2 block">
          Account Name *
        </label>
        <Input
          value={form.account_name}
          onChange={(e) => setForm({ ...form, account_name: e.target.value })}
          placeholder="e.g., Skôr Africa Limited"
          className="bg-secondary border-border"
        />
      </div>

      <div>
        <label className="text-xs font-bold uppercase tracking-widest text-primary mb-2 block">
          WhatsApp Contact (Optional)
        </label>
        <Input
          value={form.whatsapp_contact}
          onChange={(e) => setForm({ ...form, whatsapp_contact: e.target.value })}
          placeholder="+country code + number"
          className="bg-secondary border-border"
        />
      </div>

      <div className="flex gap-2">
        <Button variant="outline" className="flex-1 border-border" onClick={onCancel}>
          Cancel
        </Button>
        <Button
          className="flex-1 bg-primary text-primary-foreground"
          onClick={handleSave}
          disabled={isLoading}
        >
          {isLoading ? "Saving..." : "Save Bank Details"}
        </Button>
      </div>
      </div>
      );
      }
