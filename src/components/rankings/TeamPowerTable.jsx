import React from 'react';
import { Badge } from '@/components/ui/badge';
import { calculateTeamPowerScore, getFormString } from './rankingUtils';

const FormPill = ({ value }) => {
  const tone = value === 'W' ? 'bg-emerald-500/15 text-emerald-600' : value === 'D' ? 'bg-amber-500/15 text-amber-600' : 'bg-red-500/15 text-red-600';
  return <span className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-[10px] font-black ${tone}`}>{value}</span>;
};

export default function TeamPowerTable({ rows = [] }) {
  if (!rows.length) {
    return <div className="p-8 text-center text-sm text-muted-foreground">No team ranking data yet. Once standings are saved, this table will become active.</div>;
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[760px] text-sm">
        <thead>
          <tr className="border-b border-border/70 text-left text-xs uppercase tracking-[0.15em] text-muted-foreground">
            <th className="px-4 py-3">Rank</th>
            <th className="px-4 py-3">Club / Team</th>
            <th className="px-4 py-3 text-center">P</th>
            <th className="px-4 py-3 text-center">W</th>
            <th className="px-4 py-3 text-center">GD</th>
            <th className="px-4 py-3 text-center">Pts</th>
            <th className="px-4 py-3">Form</th>
            <th className="px-4 py-3 text-right">Power</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((team, index) => {
            const rankTone = index === 0 ? 'bg-primary text-primary-foreground' : index < 3 ? 'bg-primary/15 text-primary' : 'bg-muted text-muted-foreground';
            const form = getFormString(team).split('');
            return (
              <tr key={team.id || `${team.team_name}-${index}`} className="border-b border-border/40 hover:bg-muted/40">
                <td className="px-4 py-4"><span className={`inline-flex h-8 w-8 items-center justify-center rounded-xl font-black ${rankTone}`}>{index + 1}</span></td>
                <td className="px-4 py-4">
                  <div className="font-semibold">{team.team_name || team.name || 'Unnamed Team'}</div>
                  <div className="text-xs text-muted-foreground">{team.competition_name || team.season_name || team.group_name || 'All competitions'}</div>
                </td>
                <td className="px-4 py-4 text-center">{team.played || 0}</td>
                <td className="px-4 py-4 text-center">{team.won || 0}</td>
                <td className="px-4 py-4 text-center">{team.goal_difference || 0}</td>
                <td className="px-4 py-4 text-center font-bold">{team.points || 0}</td>
                <td className="px-4 py-4"><div className="flex gap-1">{form.map((v, i) => <FormPill key={`${v}-${i}`} value={v} />)}</div></td>
                <td className="px-4 py-4 text-right"><Badge variant="outline" className="font-black">{calculateTeamPowerScore(team)}</Badge></td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
