import React from 'react';
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

export function SponsorVisibilityChart({ data = [] }) {
  if (!data.length) return <div className="flex h-80 items-center justify-center text-sm text-muted-foreground">No visibility metrics yet.</div>;
  return (
    <div className="h-80">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data.slice(0, 10)} margin={{ top: 10, right: 10, bottom: 0, left: 0 }}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} />
          <XAxis dataKey="name" hide />
          <YAxis width={60} />
          <Tooltip />
          <Bar dataKey="impressions" radius={[8, 8, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function SponsorTrendChart({ data = [] }) {
  if (!data.length) return <div className="flex h-80 items-center justify-center text-sm text-muted-foreground">No daily trend data yet.</div>;
  return (
    <div className="h-80">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 10, right: 10, bottom: 0, left: 0 }}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} />
          <XAxis dataKey="date" minTickGap={24} />
          <YAxis width={60} />
          <Tooltip />
          <Line type="monotone" dataKey="impressions" strokeWidth={3} dot={false} />
          <Line type="monotone" dataKey="clicks" strokeWidth={2} dot={false} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
