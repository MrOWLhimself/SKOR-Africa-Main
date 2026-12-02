import React from 'react';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';

export default function PlayerLeaderboard({ players = [], metric = 'goals', label = 'Goals' }) {
  if (!players.length) {
    return <div className="p-8 text-center text-sm text-muted-foreground">No player ranking data yet.</div>;
  }

  return (
    <div className="divide-y divide-border/50">
      {players.slice(0, 20).map((player, index) => (
        <div key={player.id || `${player.full_name}-${index}`} className="flex items-center gap-4 p-4 hover:bg-muted/40">
          <div className={`flex h-8 w-8 items-center justify-center rounded-xl text-sm font-black ${index === 0 ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground'}`}>#{index + 1}</div>
          <Avatar className="h-11 w-11 border border-border">
            <AvatarImage src={player.photo_url || player.avatar_url} />
            <AvatarFallback>{(player.full_name || player.name || 'P').slice(0, 2).toUpperCase()}</AvatarFallback>
          </Avatar>
          <div className="min-w-0 flex-1">
            <p className="truncate font-semibold">{player.full_name || player.name || 'Unnamed Player'}</p>
            <p className="truncate text-xs text-muted-foreground">{player.position || 'Player'} {player.team_name ? `• ${player.team_name}` : ''}</p>
          </div>
          <Badge className="rounded-xl px-3 py-1 text-sm">{player[metric] || 0} {label}</Badge>
        </div>
      ))}
    </div>
  );
}
