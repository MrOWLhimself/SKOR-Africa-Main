import React, { useState } from "react";
import { skor } from "@/api/skorClient";
import { Button } from "@/components/ui/button";
import { Loader2, Trophy, Users, BarChart3 } from "lucide-react";
import { useNavigate } from "react-router-dom";

const ROLE_OPTIONS = [
  { id: "coach", name: "Coach", description: "Manage your coaching profile, join a team and prepare lineups.", icon: Users, color: "from-green-600 to-green-400" },
  {
    id: "player",
    name: "Player",
    description: "Showcase your skills, build your profile, and get discovered by scouts and clubs.",
    icon: Trophy,
    color: "from-blue-600 to-blue-400"
  },
  {
    id: "organizer",
    name: "Tournament Organizer",
    description: "Create and manage tournaments, handle registrations, and grow your community.",
    icon: Users,
    color: "from-purple-600 to-purple-400"
  },
  {
    id: "scout",
    name: "Scout",
    description: "Discover talent, track players, and build your scouting network.",
    icon: BarChart3,
    color: "from-amber-600 to-amber-400"
  }
];

export default function SelectRole() {
  const [selected, setSelected] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const navigate = useNavigate();

  const handleSelect = async (roleId) => {
    setSelected(roleId);
    setLoading(true);
    setError("");

    try {
      // Persist the role in the server-owned app profile as well as Auth metadata.
      // AuthContext deliberately trusts app_users over editable user metadata.
      await skor.functions.invoke("completeUserOnboarding", { role: roleId });
      await skor.auth.updateMe({ role: roleId });
      
      // Redirect to dashboard
      window.location.href = roleId === "coach" ? "/coach" : "/dashboard";
    } catch (err) {
      setError(err.message || "Failed to set role. Please try again.");
      setLoading(false);
      setSelected(null);
    }
  };

  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-4">
      <div className="w-full max-w-3xl">
        {/* Header */}
        <div className="text-center mb-12">
          <div className="font-heading text-5xl text-foreground mb-3">
            Welcome to Skôr Africa
          </div>
          <div className="text-lg text-muted-foreground mb-2">
            Choose your role to get started
          </div>
          <div className="text-sm text-muted-foreground">
            You can update this later in your profile settings
          </div>
        </div>

        {/* Error message */}
        {error && (
          <div className="mb-6 p-4 rounded-lg bg-destructive/10 text-destructive text-sm">
            {error}
          </div>
        )}

        {/* Role Options Grid */}
        <div className="grid md:grid-cols-3 gap-4 mb-8">
          {ROLE_OPTIONS.map(({ id, name, description, icon: Icon, color }) => (
            <button
              key={id}
              onClick={() => handleSelect(id)}
              disabled={loading}
              className={`relative overflow-hidden rounded-2xl p-6 text-left transition-all duration-300 border-2 ${
                selected === id
                  ? "border-primary bg-card scale-105"
                  : "border-border bg-card/50 hover:border-primary hover:bg-card"
              } ${loading && selected !== id ? "opacity-50 cursor-not-allowed" : ""}`}
            >
              {/* Gradient background */}
              <div className={`absolute inset-0 opacity-10 bg-gradient-to-br ${color}`} />

              {/* Content */}
              <div className="relative">
                {/* Icon */}
                <div className={`w-12 h-12 rounded-lg bg-gradient-to-br ${color} flex items-center justify-center mb-4`}>
                  <Icon className="w-6 h-6 text-white" />
                </div>

                {/* Title */}
                <div className="font-heading text-xl text-foreground mb-2">
                  {name}
                </div>

                {/* Description */}
                <div className="text-sm text-muted-foreground leading-relaxed">
                  {description}
                </div>

                {/* Check mark */}
                {selected === id && (
                  <div className="absolute top-4 right-4">
                    <div className="w-6 h-6 rounded-full bg-primary flex items-center justify-center">
                      <svg className="w-4 h-4 text-primary-foreground" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
                      </svg>
                    </div>
                  </div>
                )}
              </div>
            </button>
          ))}
        </div>

        {/* Action Button */}
        <div className="flex justify-center">
          <Button
            onClick={() => selected && handleSelect(selected)}
            disabled={!selected || loading}
            size="lg"
            className="w-full sm:w-auto h-12 font-bold text-base"
          >
            {loading ? (
              <>
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                Setting up your account...
              </>
            ) : (
              "Continue as " + (selected ? ROLE_OPTIONS.find(r => r.id === selected)?.name : "")
            )}
          </Button>
        </div>

        {/* Footer note */}
        <div className="mt-12 text-center text-xs text-muted-foreground">
          <p>By continuing, you agree to our{" "}
            <a href="/terms" className="text-primary hover:underline">Terms of Service</a>
            {" "}and{" "}
            <a href="/privacy" className="text-primary hover:underline">Privacy Policy</a>
          </p>
        </div>
      </div>
    </div>
  );
}
