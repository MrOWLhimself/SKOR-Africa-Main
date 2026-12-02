import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";
import { useAuth } from "@/lib/AuthContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { ChevronLeft, CheckCircle2, User } from "lucide-react";

export default function AthleticsRegister() {
  const urlParams = new URLSearchParams(window.location.search);
  const tournamentId = urlParams.get("id");
  const { user } = useAuth();
  const [done, setDone] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    athlete_name: user?.full_name || "", gender: "male", dob: "", whatsapp: "", email: user?.email || "", team_name: "",
  });
  const [selectedEvents, setSelectedEvents] = useState({});
  const [entryMarks, setEntryMarks] = useState({});
  const upd = (k, v) => setForm(p => ({ ...p, [k]: v }));

  const { data: tournament } = useQuery({
    queryKey: ["tournament", tournamentId],
    queryFn: () => skor.entities.Tournament.filter({ id: tournamentId }),
    select: d => d?.[0],
    enabled: !!tournamentId,
  });

  const { data: teams = [] } = useQuery({
    queryKey: ["teams", tournamentId],
    queryFn: () => skor.entities.Team.filter({ tournament_id: tournamentId }),
    enabled: !!tournamentId,
  });

  const { data: events = [] } = useQuery({
    queryKey: ["athletics-events", tournamentId],
    queryFn: () => skor.entities.AthleticsEvent.filter({ tournament_id: tournamentId }, "sort_order", 100),
    enabled: !!tournamentId,
  });

  const { data: existingRegistrations = [] } = useQuery({
    queryKey: ["athletics-registrations", tournamentId],
    queryFn: () => skor.entities.AthleticsRegistration.filter({ tournament_id: tournamentId }),
    enabled: !!tournamentId,
  });

  const genderEvents = events.filter(e => e.gender === form.gender || e.gender === "mixed" || e.event_category === "relay");

  const trackEvents = genderEvents.filter(e => e.event_category === "track" || e.event_category === "relay");
  const fieldEvents = genderEvents.filter(e => e.event_category?.startsWith("field"));

  const toggleEvent = (id) => setSelectedEvents(p => ({ ...p, [id]: !p[id] }));

  const handleSubmit = async () => {
    if (!form.athlete_name || !form.whatsapp || !form.email) return;
    setSaving(true);
    const eventIds = Object.entries(selectedEvents).filter(([, v]) => v).map(([k]) => k).join(",");

    // Link or create PlayerProfile for logged-in users
    let profileId = null;
    if (user) {
      const existing = await skor.entities.PlayerProfile.filter({ user_id: user.id });
      if (existing.length > 0) {
        profileId = existing[0].id;
      } else {
        const created = await skor.entities.PlayerProfile.create({
          user_id: user.id,
          full_name: form.athlete_name,
          is_public: true,
        });
        profileId = created.id;
      }
    }

    await skor.entities.AthleticsRegistration.create({
      tournament_id: tournamentId,
      athlete_name: form.athlete_name,
      gender: form.gender,
      dob: form.dob || null,
      whatsapp: form.whatsapp,
      email: form.email,
      team_name: form.team_name || null,
      event_ids: eventIds,
      entry_marks: JSON.stringify(entryMarks),
      bib_number: existingRegistrations.length + 1,
      registration_status: tournament?.registration_fee > 0 ? "Pending" : "Confirmed",
      profile_id: profileId || null,
    });
    setSaving(false);
    setDone(true);
  };

  if (done) return (
    <div className="max-w-lg mx-auto px-4 py-20 text-center">
      <CheckCircle2 className="w-16 h-16 text-green-400 mx-auto mb-4" />
      <h1 className="font-heading text-4xl mb-2">You're Registered!</h1>
      <p className="text-muted-foreground mb-4">Welcome to {tournament?.name}. Your bib number is #{existingRegistrations.length + 1}.</p>
      {!user && (
        <div className="bg-primary/10 border border-primary/30 rounded-xl p-4 text-sm">
          <p className="font-semibold mb-1">Create your Skôr Africa profile</p>
          <p className="text-muted-foreground mb-3">Sign up to track your results, personal bests, and career history permanently.</p>
          <Button onClick={() => skor.auth.redirectToLogin()} className="bg-primary text-primary-foreground">
            <User className="w-4 h-4 mr-2" /> Sign Up / Sign In
          </Button>
        </div>
      )}
    </div>
  );

  return (
    <div className="max-w-lg mx-auto px-4 py-8">
      <button onClick={() => window.history.back()} className="mb-4 flex items-center gap-2 text-muted-foreground hover:text-foreground transition-colors">
        <ChevronLeft className="w-5 h-5" /><span className="text-sm">Back</span>
      </button>

      <div className="mb-6">
        <p className="text-xs font-bold uppercase tracking-widest text-primary mb-1">🏃 Athlete Registration</p>
        <h1 className="font-heading text-3xl">{tournament?.name}</h1>
      </div>

      <div className="space-y-5">
        <div className="bg-card border border-border/50 rounded-xl p-5 space-y-4">
          <h2 className="font-heading text-xl">Personal Details</h2>
          <div>
            <Label>Full Name *</Label>
            <Input value={form.athlete_name} onChange={e => upd("athlete_name", e.target.value)} placeholder="Full name" className="bg-secondary" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Gender *</Label>
              <Select value={form.gender} onValueChange={v => upd("gender", v)}>
                <SelectTrigger className="bg-secondary"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="male">Male</SelectItem>
                  <SelectItem value="female">Female</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Date of Birth</Label>
              <Input type="date" value={form.dob} onChange={e => upd("dob", e.target.value)} className="bg-secondary" />
            </div>
          </div>
          <div>
            <Label>WhatsApp *</Label>
            <Input value={form.whatsapp} onChange={e => upd("whatsapp", e.target.value)} placeholder="+country code + number" className="bg-secondary" required />
          </div>
          <div>
            <Label>Email *</Label>
            <Input type="email" value={form.email} onChange={e => upd("email", e.target.value)} placeholder="athlete@email.com" className="bg-secondary" required />
          </div>
          {teams.length > 0 ? (
            <div>
              <Label>Team / Faculty *</Label>
              <Select value={form.team_name} onValueChange={v => upd("team_name", v)}>
                <SelectTrigger className="bg-secondary"><SelectValue placeholder="Select your team" /></SelectTrigger>
                <SelectContent>{teams.map(t => <SelectItem key={t.id} value={t.name}>{t.name}</SelectItem>)}</SelectContent>
              </Select>
            </div>
          ) : (
            <div>
              <Label>Team / Faculty</Label>
              <Input value={form.team_name} onChange={e => upd("team_name", e.target.value)} placeholder="e.g. Law FC" className="bg-secondary" />
            </div>
          )}
        </div>

        {events.length > 0 && (
          <div className="bg-card border border-border/50 rounded-xl p-5 space-y-4">
            <h2 className="font-heading text-xl">Select Events</h2>
            <p className="text-xs text-muted-foreground">Enter your personal best (entry mark) to help with seeding into heats.</p>

            {trackEvents.length > 0 && (
              <div>
                <p className="text-xs font-bold text-muted-foreground uppercase mb-2">Track</p>
                {trackEvents.map(ev => (
                  <div key={ev.id} className="py-2 border-b border-border/20 last:border-0">
                    <div className="flex items-center gap-2">
                      <Checkbox checked={!!selectedEvents[ev.id]} onCheckedChange={() => toggleEvent(ev.id)} id={ev.id} />
                      <label htmlFor={ev.id} className="text-sm cursor-pointer">{ev.event_name}</label>
                    </div>
                    {selectedEvents[ev.id] && (
                      <div className="mt-2 ml-6">
                        <Input
                          value={entryMarks[ev.id] || ""}
                          onChange={e => setEntryMarks(p => ({ ...p, [ev.id]: e.target.value }))}
                          placeholder={`Entry mark (${ev.result_type === "time" ? "e.g. 10.95s" : "e.g. 7.50m"})`}
                          className="bg-secondary text-xs h-7"
                        />
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            {fieldEvents.length > 0 && (
              <div>
                <p className="text-xs font-bold text-muted-foreground uppercase mb-2">Field</p>
                {fieldEvents.map(ev => (
                  <div key={ev.id} className="py-2 border-b border-border/20 last:border-0">
                    <div className="flex items-center gap-2">
                      <Checkbox checked={!!selectedEvents[ev.id]} onCheckedChange={() => toggleEvent(ev.id)} id={ev.id} />
                      <label htmlFor={ev.id} className="text-sm cursor-pointer">{ev.event_name}</label>
                    </div>
                    {selectedEvents[ev.id] && (
                      <div className="mt-2 ml-6">
                        <Input
                          value={entryMarks[ev.id] || ""}
                          onChange={e => setEntryMarks(p => ({ ...p, [ev.id]: e.target.value }))}
                          placeholder="Entry mark (e.g. 7.50m)"
                          className="bg-secondary text-xs h-7"
                        />
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        <Button onClick={handleSubmit} disabled={!form.athlete_name || !form.whatsapp || !form.email || saving} className="w-full bg-primary text-primary-foreground h-12 font-heading text-lg">
          {saving ? "Registering..." : "Submit Registration"}
        </Button>
      </div>
    </div>
  );
}