import React, { useState, useEffect } from "react";
import { Copy, CheckCircle, ExternalLink, AlertCircle, Zap, Save, Eye, EyeOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase";

const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL || "https://cqnvtzzenifzeojeotcx.supabase.co").replace(/\/$/, "");
const WEBHOOK_URL = `${SUPABASE_URL}/functions/v1/paystack-webhook`;

export default function AdminPaystack() {
  const [copied, setCopied] = useState(false);
  const [testing, setTesting] = useState(false);
  const [keyValue, setKeyValue] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [saving, setSaving] = useState(false);
  const [configured, setConfigured] = useState(false);

  useEffect(() => {
    loadKey();
  }, []);

  const loadKey = async () => {
    try {
      const { data, error } = await supabase.functions.invoke("platform-integration-config-v23", {
        body: { action: "status" },
      });
      if (error) throw error;
      const paystack = data?.data?.items?.find(item => item.integration === "paystack");
      setConfigured(Boolean(paystack?.configured));
    } catch (error) {
      console.error("Unable to load Paystack status", error);
    }
  };

  const saveKey = async () => {
    if (!keyValue.trim()) {
      toast.error("Please enter a Paystack Secret Key");
      return;
    }
    setSaving(true);
    try {
      const { data, error } = await supabase.functions.invoke("platform-integration-config-v23", {
        body: { action: "save_paystack", secret_key: keyValue.trim() },
      });
      if (error) throw error;
      if (!data?.success) throw new Error(data?.error || "Unable to save Paystack key");
      setConfigured(true);
      setKeyValue("");
      toast.success("Paystack key saved securely");
    } catch (error) {
      toast.error(error?.message || "Unable to save Paystack key");
    } finally {
      setSaving(false);
    }
  };

  const copyUrl = () => {
    navigator.clipboard.writeText(WEBHOOK_URL);
    setCopied(true);
    toast.success("Webhook URL copied!");
    setTimeout(() => setCopied(false), 2000);
  };

  const testWebhook = async () => {
    setTesting(true);
    try {
      const { data, error } = await supabase.functions.invoke("platform-integration-config-v23", {
        body: { action: "test_paystack" },
      });
      if (error) throw error;
      if (data?.success && data?.data?.passed) toast.success("Paystack connection is working");
      else toast.error(data?.data?.message || data?.error || "Paystack connection failed");
    } catch (error) {
      toast.error(error?.message || "Connection failed. Check your Paystack Secret Key");
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="space-y-8 max-w-2xl">
      <div>
        <h2 className="font-heading text-3xl mb-1">PAYSTACK SETUP</h2>
        <p className="text-muted-foreground text-sm">Configure Paystack to collect registration fees from teams.</p>
      </div>

      {/* Step 1 — Secret Key */}
      <div className="rounded-xl border border-border bg-card p-5 space-y-4">
        <div className="flex items-center gap-2">
          <div className="w-6 h-6 rounded-full bg-primary text-primary-foreground text-xs font-bold flex items-center justify-center">1</div>
          <h3 className="font-semibold">Secret Key</h3>
          {configured && <span className="text-xs bg-green-500/15 text-green-400 px-2 py-0.5 rounded-full font-medium">Configured</span>}
        </div>
        <p className="text-sm text-muted-foreground">Enter your Paystack Secret Key. It is stored through SKOR's secure server-side integration vault, not in the browser.</p>
        <div className="space-y-2">
          <Label>Paystack Secret Key</Label>
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Input
                type={showKey ? "text" : "password"}
                value={keyValue}
                onChange={e => setKeyValue(e.target.value)}
                placeholder="sk_live_xxxxxxxxxxxxxxxx"
                className="bg-secondary pr-10"
              />
              <button
                type="button"
                onClick={() => setShowKey(!showKey)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              >
                {showKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            <Button onClick={saveKey} disabled={saving} className="bg-primary text-primary-foreground gap-1 shrink-0">
              <Save className="w-4 h-4" />
              {saving ? "Saving..." : "Save"}
            </Button>
          </div>
        </div>
        <Button variant="outline" size="sm" onClick={testWebhook} disabled={testing}>
          <Zap className="w-3.5 h-3.5 mr-1" />
          {testing ? "Testing..." : "Test Connection"}
        </Button>
      </div>

      {/* Step 2 — Webhook URL */}
      <div className="rounded-xl border border-border bg-card p-5 space-y-3">
        <div className="flex items-center gap-2">
          <div className="w-6 h-6 rounded-full bg-primary text-primary-foreground text-xs font-bold flex items-center justify-center">2</div>
          <h3 className="font-semibold">Add Webhook to Paystack</h3>
        </div>
        <p className="text-sm text-muted-foreground">
          Copy the URL below and paste it in your <strong>Paystack Dashboard → Settings → API Keys & Webhooks → Webhook URL</strong>.
        </p>
        <div className="flex items-center gap-2 bg-secondary rounded-lg px-3 py-2.5">
          <code className="text-xs text-primary flex-1 break-all">{WEBHOOK_URL}</code>
          <button onClick={copyUrl} className="shrink-0 text-muted-foreground hover:text-white transition-colors">
            {copied ? <CheckCircle className="w-4 h-4 text-green-400" /> : <Copy className="w-4 h-4" />}
          </button>
        </div>
        <a
          href="https://dashboard.paystack.com/#/settings/developer"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 text-xs text-primary hover:underline"
        >
          Open Paystack Webhook Settings <ExternalLink className="w-3 h-3" />
        </a>
      </div>

      {/* Step 3 — How it works */}
      <div className="rounded-xl border border-border bg-card p-5 space-y-3">
        <div className="flex items-center gap-2">
          <div className="w-6 h-6 rounded-full bg-primary text-primary-foreground text-xs font-bold flex items-center justify-center">3</div>
          <h3 className="font-semibold">How It Works</h3>
        </div>
        <ul className="space-y-2 text-sm text-muted-foreground">
          {[
            "Team fills in registration form and clicks \"Register & Pay\"",
            "App creates the team record and redirects to Paystack checkout",
            "After successful payment, Paystack sends a webhook to the URL above",
            "App verifies the webhook, marks the team as Paid, and logs a PaymentRecord",
            "SKOR updates the payment record and registration status automatically",
          ].map((step, i) => (
            <li key={i} className="flex items-start gap-2">
              <span className="text-primary mt-0.5">→</span>
              <span>{step}</span>
            </li>
          ))}
        </ul>
      </div>

      {/* Warning */}
      <div className="flex items-start gap-3 bg-yellow-500/10 border border-yellow-500/30 rounded-xl p-4 text-sm">
        <AlertCircle className="w-4 h-4 text-yellow-400 mt-0.5 shrink-0" />
        <p className="text-yellow-200">
          Make sure you're using your <strong>Live Secret Key</strong> in production and your <strong>Test Secret Key</strong> during development. The webhook URL stays the same for both.
        </p>
      </div>
    </div>
  );
}