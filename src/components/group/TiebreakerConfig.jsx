import React, { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Settings } from "lucide-react";

export default function TiebreakerConfig({ groupId, onSave }) {
  const [showDialog, setShowDialog] = useState(false);
  const [tiebreakers, setTiebreakers] = useState({
    head_to_head: true,
    goal_difference: true,
    goals_for: true,
    fair_play: false,
  });

  const handleSave = () => {
    onSave(tiebreakers);
    setShowDialog(false);
  };

  return (
    <>
      <Button variant="outline" size="sm" onClick={() => setShowDialog(true)} className="gap-2">
        <Settings className="w-3.5 h-3.5" /> Tiebreakers
      </Button>

      <Dialog open={showDialog} onOpenChange={setShowDialog}>
        <DialogContent className="bg-card border-border">
          <DialogHeader>
            <DialogTitle className="font-heading">Tiebreaker Rules</DialogTitle>
          </DialogHeader>

          <div className="space-y-3 mt-4">
            {[
              { key: "head_to_head", label: "Head-to-Head Record" },
              { key: "goal_difference", label: "Goal Difference" },
              { key: "goals_for", label: "Goals For" },
              { key: "fair_play", label: "Fair Play (Yellow Cards)" },
            ].map((rule) => (
              <label key={rule.key} className="flex items-center gap-3 p-3 rounded-lg hover:bg-secondary/50 cursor-pointer">
                <input
                  type="checkbox"
                  checked={tiebreakers[rule.key]}
                  onChange={(e) =>
                    setTiebreakers((t) => ({
                      ...t,
                      [rule.key]: e.target.checked,
                    }))
                  }
                  className="w-4 h-4"
                />
                <span className="text-sm font-medium">{rule.label}</span>
              </label>
            ))}
          </div>

          <Button onClick={handleSave} className="w-full bg-primary text-primary-foreground mt-4">
            Save Rules
          </Button>
        </DialogContent>
      </Dialog>
    </>
  );
}