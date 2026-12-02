import React, { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Copy, Link2, Mail, Users } from "lucide-react";
import { toast } from "sonner";

export default function RegistrationTokens({ tournamentId, teamId }) {
  const [showDialog, setShowDialog] = useState(false);
  const [captainEmail, setCaptainEmail] = useState("");
  const [playerEmails, setPlayerEmails] = useState("");
  const [generatedTokens, setGeneratedTokens] = useState(null);

  const generateTokensMutation = useMutation({
    mutationFn: (data) => skor.functions.invoke("generateRegistrationTokens", data),
    onSuccess: (res) => {
      setGeneratedTokens(res.data.tokens);
      toast.success("Registration links generated!");
    },
  });

  const handleGenerate = async () => {
    const emails = playerEmails.split("\n").filter(e => e.trim());
    generateTokensMutation.mutate({
      tournament_id: tournamentId,
      team_id: teamId,
      captain_email: captainEmail || null,
      player_emails: emails,
    });
  };

  const copyToClipboard = (text) => {
    navigator.clipboard.writeText(text);
    toast.success("Copied!");
  };

  return (
    <>
      <Button onClick={() => setShowDialog(true)} className="gap-2 bg-primary text-primary-foreground">
        <Link2 className="w-4 h-4" /> Generate Registration Links
      </Button>

      <Dialog open={showDialog} onOpenChange={setShowDialog}>
        <DialogContent className="bg-card border-border max-w-2xl">
          <DialogHeader>
            <DialogTitle className="font-heading">Generate Registration Links</DialogTitle>
          </DialogHeader>

          <div className="space-y-4 mt-4">
            {!generatedTokens ? (
              <>
                <div>
                  <label className="text-xs font-bold uppercase block mb-1">Captain Email</label>
                  <Input
                    placeholder="captain@example.com"
                    value={captainEmail}
                    onChange={(e) => setCaptainEmail(e.target.value)}
                    className="bg-secondary"
                  />
                </div>

                <div>
                  <label className="text-xs font-bold uppercase block mb-1">Player Emails (one per line)</label>
                  <textarea
                    placeholder="player1@example.com&#10;player2@example.com"
                    value={playerEmails}
                    onChange={(e) => setPlayerEmails(e.target.value)}
                    className="w-full p-3 rounded-lg bg-secondary border-0 h-32 text-sm"
                  />
                </div>

                <Button
                  onClick={handleGenerate}
                  disabled={generateTokensMutation.isPending}
                  className="w-full bg-primary text-primary-foreground"
                >
                  {generateTokensMutation.isPending ? "Generating..." : "Generate Links"}
                </Button>
              </>
            ) : (
              <div className="space-y-4">
                <div className="bg-secondary/50 p-4 rounded-lg space-y-3">
                  {generatedTokens.map((token, i) => (
                    <div key={i} className="bg-card p-3 rounded-lg border border-border/50">
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-xs font-bold uppercase flex items-center gap-1">
                          {token.type === "organizer" && <Mail className="w-3 h-3" />}
                          {token.type === "captain" && <Users className="w-3 h-3" />}
                          {token.type === "player" && <Users className="w-3 h-3" />}
                          {token.type.charAt(0).toUpperCase() + token.type.slice(1)}
                          {token.email && ` — ${token.email}`}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 bg-secondary p-2 rounded text-xs font-mono">
                        <span className="flex-1 truncate">{token.link}</span>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => copyToClipboard(token.link)}
                          className="h-6 w-6 p-0"
                        >
                          <Copy className="w-3 h-3" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
                <Button
                  onClick={() => setShowDialog(false)}
                  className="w-full bg-primary text-primary-foreground"
                >
                  Done
                </Button>
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}