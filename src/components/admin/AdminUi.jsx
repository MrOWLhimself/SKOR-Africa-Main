import React from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight, Inbox } from "lucide-react";

// Small shared building blocks so every admin panel looks the same.

const fmt = (v) => (typeof v === "number" ? v.toLocaleString() : v ?? "—");

export function AdminStat({ label, value, hint, icon: Icon, tone = "default", href, loading, trend }) {
  const toneRing = tone === "alert" ? "border-amber-400/30 bg-amber-400/[.04]" : tone === "live" ? "border-red-400/30 bg-red-400/[.04]" : "border-border/60 bg-card";
  const inner = (
    <div className={`group relative h-full rounded-2xl border p-4 transition-colors ${toneRing} ${href ? "hover:border-primary/40" : ""}`}>
      <div className="flex items-start justify-between gap-2">
        <p className="text-[10px] font-bold uppercase tracking-[.16em] text-muted-foreground">{label}</p>
        {Icon && <Icon className={`h-4 w-4 shrink-0 ${tone === "alert" ? "text-amber-300" : tone === "live" ? "text-red-400" : "text-primary/80"}`} aria-hidden="true" />}
      </div>
      {loading ? (
        <div className="mt-3 h-8 w-20 animate-pulse rounded-md bg-secondary" />
      ) : (
        <p className="mt-2 font-heading text-[2rem] leading-none tabular-nums">{fmt(value)}</p>
      )}
      <div className="mt-2 flex min-h-[1rem] items-center gap-2 text-xs text-muted-foreground">
        {trend != null && (
          <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${trend >= 0 ? "bg-primary/15 text-primary" : "bg-red-500/15 text-red-300"}`}>
            {trend >= 0 ? "+" : ""}{trend}%
          </span>
        )}
        {hint && <span className="truncate">{hint}</span>}
      </div>
      {href && <ArrowUpRight className="absolute bottom-3 right-3 h-3.5 w-3.5 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" aria-hidden="true" />}
    </div>
  );
  if (!href) return inner;
  return href.startsWith("?") || href.startsWith("/") ? <Link to={href} className="block h-full">{inner}</Link> : <a href={href} className="block h-full">{inner}</a>;
}

export function AdminCard({ title, subtitle, action, children, padded = true, className = "" }) {
  return (
    <section className={`overflow-hidden rounded-2xl border border-border/60 bg-card ${className}`}>
      {(title || action) && (
        <header className="flex items-center justify-between gap-3 border-b border-border/50 px-4 py-3">
          <div className="min-w-0">
            {title && <h3 className="truncate text-sm font-bold">{title}</h3>}
            {subtitle && <p className="truncate text-xs text-muted-foreground">{subtitle}</p>}
          </div>
          {action}
        </header>
      )}
      <div className={padded ? "p-4" : ""}>{children}</div>
    </section>
  );
}

export function AdminEmpty({ icon: Icon = Inbox, text = "Nothing here yet." }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-4 py-10 text-center text-sm text-muted-foreground">
      <Icon className="h-6 w-6 opacity-60" aria-hidden="true" />
      <p>{text}</p>
    </div>
  );
}

export function AdminPageHeader({ eyebrow, title, description, actions }) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        {eyebrow && <p className="text-[10px] font-black uppercase tracking-[.22em] text-primary">{eyebrow}</p>}
        <h1 className="mt-1 font-heading text-3xl leading-none sm:text-4xl">{title}</h1>
        {description && <p className="mt-2 max-w-2xl text-sm text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap gap-2">{actions}</div>}
    </div>
  );
}
