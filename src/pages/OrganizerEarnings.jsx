import React from "react";
import { useAuth } from "@/lib/AuthContext";
import EarningsDashboard from "@/components/earnings/EarningsDashboard";
import { ChevronLeft } from "lucide-react";

export default function OrganizerEarnings() {
  const { user } = useAuth();

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8">
      <button onClick={() => window.history.back()} className="flex items-center gap-2 text-muted-foreground hover:text-foreground mb-6">
        <ChevronLeft className="w-5 h-5" />
        Back
      </button>

      <h1 className="font-heading text-4xl mb-2">EARNINGS & PAYOUTS</h1>
      <p className="text-muted-foreground mb-8">Manage your revenue and bank account</p>

      <EarningsDashboard />
    </div>
  );
}