import React from 'react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Input } from '@/components/ui/input';

export default function RankingFilters({ competitions = [], seasons = [], filters, onChange }) {
  const set = (key, value) => onChange({ ...filters, [key]: value });
  return (
    <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
      <Input
        placeholder="Search team or player..."
        value={filters.search}
        onChange={(e) => set('search', e.target.value)}
        className="h-11"
      />
      <Select value={filters.competitionId} onValueChange={(v) => set('competitionId', v)}>
        <SelectTrigger className="h-11"><SelectValue placeholder="Competition" /></SelectTrigger>
        <SelectContent>
          <SelectItem value="all">All competitions</SelectItem>
          {competitions.map(c => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
        </SelectContent>
      </Select>
      <Select value={filters.seasonId} onValueChange={(v) => set('seasonId', v)}>
        <SelectTrigger className="h-11"><SelectValue placeholder="Season" /></SelectTrigger>
        <SelectContent>
          <SelectItem value="all">All seasons</SelectItem>
          {seasons.map(s => <SelectItem key={s.id} value={s.id}>{s.name || s.year}</SelectItem>)}
        </SelectContent>
      </Select>
      <Select value={filters.scope} onValueChange={(v) => set('scope', v)}>
        <SelectTrigger className="h-11"><SelectValue placeholder="Scope" /></SelectTrigger>
        <SelectContent>
          <SelectItem value="all">All records</SelectItem>
          <SelectItem value="verified">Verified only</SelectItem>
          <SelectItem value="active">Active season</SelectItem>
        </SelectContent>
      </Select>
    </div>
  );
}
