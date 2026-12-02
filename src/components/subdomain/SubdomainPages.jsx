import React from "react";

export function SubdomainNotFound({ subdomain }) {
  return (
    <div style={{ minHeight: "100vh", background: "#0D1117", display: "flex", alignItems: "center", justifyContent: "center", fontFamily: "DM Sans, sans-serif", padding: 24 }}>
      <div style={{ textAlign: "center", maxWidth: 480 }}>
        <p style={{ fontSize: 64, marginBottom: 8 }}>⚽</p>
        <h1 style={{ fontFamily: "Bebas Neue, sans-serif", fontSize: 48, color: "#fff", margin: "0 0 8px" }}>
          SUBDOMAIN NOT FOUND
        </h1>
        <p style={{ color: "rgba(255,255,255,0.45)", fontSize: 16, marginBottom: 6 }}>
          <strong style={{ color: "rgba(255,255,255,0.7)" }}>{subdomain}.skor.africa</strong> is not linked to any club or competition.
        </p>
        <p style={{ color: "rgba(255,255,255,0.3)", fontSize: 13, marginBottom: 32 }}>
          If you're a club manager, set up your subdomain from your Manager Dashboard.
        </p>
        <a href="https://skor.africa" style={{ display: "inline-block", background: "#BFFE00", color: "#0D1117", borderRadius: 12, padding: "12px 28px", fontWeight: 800, fontSize: 14, textDecoration: "none", letterSpacing: "0.05em" }}>
          Go to Skor Africa →
        </a>
      </div>
    </div>
  );
}

export function SubdomainPrivate({ name }) {
  return (
    <div style={{ minHeight: "100vh", background: "#0D1117", display: "flex", alignItems: "center", justifyContent: "center", fontFamily: "DM Sans, sans-serif", padding: 24 }}>
      <div style={{ textAlign: "center", maxWidth: 420 }}>
        <p style={{ fontSize: 56, marginBottom: 8 }}>🔒</p>
        <h1 style={{ fontFamily: "Bebas Neue, sans-serif", fontSize: 44, color: "#fff", margin: "0 0 8px" }}>
          THIS SITE IS PRIVATE
        </h1>
        {name && <p style={{ color: "rgba(255,255,255,0.5)", fontSize: 15, marginBottom: 8 }}>{name}</p>}
        <p style={{ color: "rgba(255,255,255,0.35)", fontSize: 13, marginBottom: 32 }}>
          This club or competition site is currently set to private by the owner.
        </p>
        <a href="https://skor.africa" style={{ display: "inline-block", background: "rgba(255,255,255,0.08)", color: "#fff", border: "1px solid rgba(255,255,255,0.15)", borderRadius: 12, padding: "12px 28px", fontWeight: 700, fontSize: 14, textDecoration: "none" }}>
          ← Back to Skor Africa
        </a>
      </div>
    </div>
  );
}

export function CustomDomainNotConfigured({ hostname }) {
  return (
    <div style={{ minHeight: "100vh", background: "#0D1117", display: "flex", alignItems: "center", justifyContent: "center", fontFamily: "DM Sans, sans-serif", padding: 24 }}>
      <div style={{ textAlign: "center", maxWidth: 500 }}>
        <p style={{ fontSize: 58, marginBottom: 8 }}>🌐</p>
        <h1 style={{ fontFamily: "Bebas Neue, sans-serif", fontSize: 46, color: "#fff", margin: "0 0 8px" }}>
          DOMAIN NOT CONFIGURED
        </h1>
        <p style={{ color: "rgba(255,255,255,0.5)", fontSize: 15, marginBottom: 8 }}>
          <strong style={{ color: "rgba(255,255,255,0.75)" }}>{hostname}</strong> is not linked to a SKÔR Africa microsite yet.
        </p>
        <p style={{ color: "rgba(255,255,255,0.35)", fontSize: 13, marginBottom: 28 }}>
          If this is your domain, add it inside your Club or Competition site settings after pointing DNS to SKÔR Africa.
        </p>
        <a href="https://skor.africa" style={{ display: "inline-block", background: "#BFFE00", color: "#0D1117", borderRadius: 12, padding: "12px 28px", fontWeight: 800, fontSize: 14, textDecoration: "none", letterSpacing: "0.05em" }}>
          Visit Skor Africa →
        </a>
      </div>
    </div>
  );
}
