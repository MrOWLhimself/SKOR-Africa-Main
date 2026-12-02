import React from "react";

export default function TeamCrest({ logo, name, size = "md" }) {
  const sizes = {
    sm: "w-9 h-9 text-xs",
    md: "w-12 h-12 text-sm",
    lg: "w-16 h-16 text-lg",
  };
  const initials = String(name || "SK").split(" ").slice(0, 2).map(w => w[0]).join("").toUpperCase();

  if (logo) {
    return <img src={logo} alt={name} className={`${sizes[size]} rounded-2xl object-cover bg-muted border border-white/10`} />;
  }

  return (
    <div className={`${sizes[size]} rounded-2xl bg-primary/10 text-primary border border-primary/20 flex items-center justify-center font-heading`}>
      {initials || "SK"}
    </div>
  );
}
