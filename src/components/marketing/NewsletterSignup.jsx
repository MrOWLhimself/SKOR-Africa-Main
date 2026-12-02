import React, { useState } from "react";
import { skor } from "@/api/skorClient";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Zap, CheckCircle2 } from "lucide-react";

export default function NewsletterSignup({ source = "landing" }) {
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!email) return;
    setLoading(true);
    setError("");
    try {
      const { error: failure } = await skor.supabase.rpc("subscribe_newsletter_public", {
        p_email: email.trim(), p_name: name.trim(), p_source: source,
      });
      if (failure) throw failure;
      setSubmitted(true);
    } catch {
      setError("We couldn't save your subscription. Please try again.");
    } finally { setLoading(false); }
  };

  return (
    <div className="relative rounded-3xl overflow-hidden bg-card border border-border/50 p-5 sm:p-12">
      <div className="absolute inset-0 opacity-5" style={{
        backgroundImage: `repeating-linear-gradient(45deg, hsl(var(--primary)) 0, hsl(var(--primary)) 1px, transparent 0, transparent 50%)`,
        backgroundSize: "20px 20px"
      }} />
      <div className="relative text-center max-w-xl mx-auto">
        <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-primary/10 border border-primary/20 mb-4">
          <Zap className="w-3 h-3 text-primary" />
          <span className="text-xs text-primary font-medium">Stay in the Loop</span>
        </div>
        <h2 className="font-heading text-3xl sm:text-4xl mb-3">JOIN THE SKÔR COMMUNITY</h2>
        <p className="text-muted-foreground text-sm mb-8">Get tournament updates, player spotlights, and African sports news delivered to your inbox.</p>

        {error && <p role="alert" className="mb-4 text-sm text-red-400">{error}</p>}
        {submitted ? (
          <div className="flex flex-col items-center gap-3">
            <CheckCircle2 className="w-12 h-12 text-primary" />
            <p className="font-heading text-xl">YOU'RE IN!</p>
            <p className="text-muted-foreground text-sm">Welcome to the Skôr Africa community.</p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-3 max-w-md mx-auto">
            <Input value={name} onChange={e => setName(e.target.value)} aria-label="Your name" autoComplete="name" placeholder="Your name" className="bg-secondary border-border min-h-11 text-base" />
            <Input type="email" value={email} onChange={e => setEmail(e.target.value)} aria-label="Your email" autoComplete="email" placeholder="Your email" required className="bg-secondary border-border min-h-11 text-base" />
            <Button type="submit" disabled={loading || !email} className="bg-primary text-primary-foreground font-bold whitespace-nowrap hover:bg-primary/90">
              {loading ? "Joining..." : "Subscribe"}
            </Button>
          </form>
        )}
      </div>
    </div>
  );
}