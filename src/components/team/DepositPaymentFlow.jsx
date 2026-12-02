import React, { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { CreditCard, DollarSign } from "lucide-react";
import { toast } from "sonner";
import { formatCurrency } from "@/lib/constants";

export default function DepositPaymentFlow({ team, tournament, onPaymentSuccess }) {
  const [showDialog, setShowDialog] = useState(false);
  const [paymentMode, setPaymentMode] = useState("deposit"); // deposit, full, installment
  const [amount, setAmount] = useState("");

  const registrationFee = tournament?.registration_fee || 0;
  const currencyCode = tournament?.currency_code || null;
  const money = (v) => formatCurrency(v, currencyCode, tournament?.locale || "en");
  const minimumDeposit = Math.ceil(registrationFee * (tournament?.minimum_deposit_percent || 100) / 100);
  const teamPaid = team?.amount_paid || 0;
  const remainingAmount = Math.max(0, registrationFee - teamPaid);

  const handlePayment = async () => {
    if (!amount || parseFloat(amount) <= 0) {
      toast.error("Enter a valid amount");
      return;
    }

    const paymentAmount = parseFloat(amount);
    if (paymentMode === "deposit" && paymentAmount < minimumDeposit) {
      toast.error(`Minimum deposit is ${money(minimumDeposit)}`);
      return;
    }
    if (paymentAmount > remainingAmount) {
      toast.error(`Cannot exceed ${money(remainingAmount)}`);
      return;
    }

    toast.success("Payment initiated...");
    onPaymentSuccess?.({ amount: paymentAmount, mode: paymentMode });
    setShowDialog(false);
  };

  return (
    <>
      <Button onClick={() => setShowDialog(true)} className="gap-2 bg-primary text-primary-foreground">
        <CreditCard className="w-4 h-4" /> Make Payment
      </Button>

      <Dialog open={showDialog} onOpenChange={setShowDialog}>
        <DialogContent className="bg-card border-border max-w-md">
          <DialogHeader>
            <DialogTitle className="font-heading">Payment for {team?.name}</DialogTitle>
          </DialogHeader>

          <div className="space-y-4 mt-4">
            {/* Status */}
            <div className="bg-secondary/50 p-4 rounded-xl space-y-2">
              <p className="text-xs text-muted-foreground">REGISTRATION FEE</p>
              <p className="text-3xl font-heading">{money(registrationFee)}</p>
              <div className="flex items-center justify-between text-xs mt-3">
                <span>Paid: {money(teamPaid)}</span>
                <span>Remaining: {money(remainingAmount)}</span>
              </div>
              <div className="w-full bg-muted rounded-full h-2 overflow-hidden">
                <div className="bg-primary h-full transition-all" style={{ width: `${(teamPaid / registrationFee) * 100}%` }} />
              </div>
            </div>

            {/* Payment modes */}
            <div className="grid grid-cols-3 gap-2">
              {[
                { mode: "deposit", label: "Deposit", desc: `${money(minimumDeposit)}+` },
                { mode: "installment", label: "Installment", desc: "Pay later" },
                { mode: "full", label: "Full", desc: "Pay all" },
              ].map((opt) => (
                <button
                  key={opt.mode}
                  onClick={() => setPaymentMode(opt.mode)}
                  className={`p-3 rounded-lg transition-all text-xs text-center ${
                    paymentMode === opt.mode ? "bg-primary text-primary-foreground" : "bg-secondary"
                  }`}
                >
                  <p className="font-bold">{opt.label}</p>
                  <p className="text-[10px] opacity-75">{opt.desc}</p>
                </button>
              ))}
            </div>

            {/* Amount input */}
            <div>
              <label className="text-xs font-bold uppercase block mb-1">Amount</label>
              <div className="flex items-center gap-2">
                <DollarSign className="w-4 h-4 text-muted-foreground" />
                <Input
                  type="number"
                  placeholder={
                    paymentMode === "deposit"
                      ? `Min: ${minimumDeposit}`
                      : paymentMode === "full"
                      ? registrationFee.toString()
                      : "0"
                  }
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  max={remainingAmount}
                  className="bg-secondary"
                />
              </div>
            </div>

            {/* Bank details */}
            <div className="bg-secondary/50 p-3 rounded-lg text-xs space-y-1">
              <p className="font-bold">Transfer to:</p>
              <p>Bank: First Bank</p>
              <p>Account: 1234567890</p>
              <p>Name: Skôr Africa Ltd</p>
            </div>

            <Button onClick={handlePayment} className="w-full bg-primary text-primary-foreground">
              Proceed to Payment
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}