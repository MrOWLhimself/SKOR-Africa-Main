import React from "react";

export function SectionHeader({ label }) {
  return (
    <p className="text-[10px] font-extrabold uppercase tracking-widest text-primary mb-3">
      {label}
    </p>
  );
}

export function SettingsRow({ icon: RowIcon, label, subtitle, action }) {
  return (
    <div className="flex items-center gap-3 py-3 border-b border-border/40 last:border-0">
      {RowIcon && (
        <div className="w-9 h-9 rounded-xl bg-secondary flex items-center justify-center shrink-0">
          <RowIcon className="w-4 h-4 text-muted-foreground" />
        </div>
      )}
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium text-foreground">{label}</p>
        {subtitle && <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">{subtitle}</p>}
      </div>
      <div className="shrink-0">{action}</div>
    </div>
  );
}

export function EditButton({ onClick, label = "Edit" }) {
  return (
    <button
      onClick={onClick}
      className="text-xs font-semibold text-primary border border-primary/40 rounded-full px-3 py-1 hover:bg-primary/10 transition-colors"
    >
      {label}
    </button>
  );
}

export function PrintButton({ onClick }) {
  return (
    <button
      onClick={onClick}
      className="text-xs font-semibold text-blue-400 border border-blue-400/40 rounded-full px-3 py-1 hover:bg-blue-400/10 transition-colors"
    >
      Print
    </button>
  );
}

export function SettingsCard({ children }) {
  return (
    <div className="bg-card rounded-2xl border border-border/50 px-4">
      {children}
    </div>
  );
}

export function ToggleSwitch({ checked, onChange }) {
  return (
    <button
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
        checked ? "bg-primary" : "bg-secondary"
      }`}
    >
      <span
        className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
          checked ? "translate-x-6" : "translate-x-1"
        }`}
      />
    </button>
  );
}

export function BottomSheet({ open, onClose, title, children }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center px-4" onClick={onClose}>
      <div className="absolute inset-0 bg-black/60" />
      <div
        className="relative bg-card rounded-3xl border border-border w-full max-w-lg max-h-[90vh] overflow-y-auto shadow-2xl"
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 pt-5 pb-3 border-b border-border/50">
          <h3 className="font-heading text-2xl">{title}</h3>
          <button onClick={onClose} className="text-muted-foreground hover:text-foreground text-xl leading-none">✕</button>
        </div>
        <div className="px-5 py-4">{children}</div>
      </div>
    </div>
  );
}