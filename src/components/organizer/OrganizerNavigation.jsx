import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Home, Trophy, CalendarDays, Users, Settings, FileText } from 'lucide-react';
import { cn } from '@/lib/utils';

export const ORGANIZER_SECTIONS = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'competitions', label: 'Competitions', icon: Trophy },
  { id: 'matches', label: 'Matches', icon: CalendarDays },
  { id: 'people', label: 'People', icon: Users },
  { id: 'reports', label: 'Reports', icon: FileText },
  { id: 'settings', label: 'Settings', icon: Settings },
];
export default function OrganizerNavigation({ mobile = false }) {
  const location = useLocation();
  const active = location.pathname === '/organizer-hub' ? new URLSearchParams(location.search).get('section') || 'home' : location.pathname.startsWith('/matches/') ? 'matches' : location.pathname==='/settings' ? 'settings' : 'competitions';
  return <nav aria-label="Organizer navigation" className={mobile ? 'fixed inset-x-0 bottom-0 z-40 border-t border-border bg-background pb-[env(safe-area-inset-bottom)] md:hidden' : 'mb-6 rounded-xl border border-border bg-card p-1'}>
    <div className="grid grid-cols-6">{ORGANIZER_SECTIONS.map(({ id, label, icon: Icon }) => <Link key={id} to={`/organizer-hub?section=${id}`} aria-current={active === id ? 'page' : undefined} className={cn('flex min-h-14 min-w-0 items-center justify-center gap-2 rounded-lg px-1 py-2 text-xs font-medium', mobile ? 'flex-col gap-1 text-[10px]' : 'flex-col gap-1 text-[11px] sm:flex-row sm:gap-2 sm:text-xs', active === id ? 'bg-primary/10 text-primary' : 'text-muted-foreground hover:bg-secondary hover:text-foreground')}><Icon className="h-4 w-4 shrink-0" /><span>{label}</span></Link>)}</div>
  </nav>;
}
