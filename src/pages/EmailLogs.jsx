import React, { useState, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { skor } from '@/api/skorClient';
import { useAuth } from '@/lib/AuthContext';
import { useNavigate } from 'react-router-dom';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Mail, Filter, ChevronLeft } from 'lucide-react';
import { isSuperAdmin } from '@/lib/permissionEngine';

export default function EmailLogs() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [typeFilter, setTypeFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');

  const { data: logs = [], isLoading } = useQuery({
    queryKey: ['email-logs'],
    queryFn: () => skor.entities.EmailNotification.list('-created_date', 500),
  });

  const filtered = useMemo(() => {
    return logs.filter(log => {
      const typeMatch = typeFilter === 'all' || log.notification_type === typeFilter;
      const statusMatch = statusFilter === 'all' || log.status === statusFilter;
      return typeMatch && statusMatch;
    });
  }, [logs, typeFilter, statusFilter]);

  // Admin-only access
  if (!isSuperAdmin(user)) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16 text-center">
        <Mail className="w-12 h-12 text-muted-foreground mx-auto mb-4" />
        <h1 className="font-heading text-3xl mb-2">Admin Only</h1>
        <p className="text-muted-foreground mb-6">Email logs are only accessible to administrators.</p>
        <Button onClick={() => navigate('/dashboard')}>Back to Dashboard</Button>
      </div>
    );
  }

  const types = [...new Set(logs.map(l => l.notification_type))];
  const statuses = [...new Set(logs.map(l => l.status))];

  const statusBadgeClass = (status) => {
    switch (status) {
      case 'sent':
        return 'bg-lime-500/20 text-lime-400 border-lime-500/30';
      case 'failed':
        return 'bg-red-500/20 text-red-400 border-red-500/30';
      case 'pending':
        return 'bg-amber-500/20 text-amber-400 border-amber-500/30';
      default:
        return 'bg-muted text-muted-foreground';
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8">
      {/* Header */}
      <button
        onClick={() => navigate(-1)}
        className="mb-4 flex items-center gap-2 text-muted-foreground hover:text-foreground transition-colors"
      >
        <ChevronLeft className="w-5 h-5" />
        <span className="text-sm">Back</span>
      </button>

      <div className="mb-8">
        <div className="flex items-center gap-3 mb-2">
          <Mail className="w-8 h-8 text-primary" />
          <h1 className="font-heading text-4xl">Email Logs</h1>
        </div>
        <p className="text-muted-foreground">Monitor all notifications sent by the platform.</p>
      </div>

      {/* Filters */}
      <div className="mb-6 flex flex-wrap gap-4 items-center bg-card border border-border/50 rounded-xl p-4">
        <Filter className="w-4 h-4 text-muted-foreground" />

        <div>
          <label className="text-xs text-muted-foreground uppercase font-bold block mb-1">Type</label>
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="bg-secondary border border-border rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:border-primary/50"
          >
            <option value="all">All Types</option>
            {types.map((t) => (
              <option key={t} value={t}>
                {t.replace('_', ' ')}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="text-xs text-muted-foreground uppercase font-bold block mb-1">Status</label>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="bg-secondary border border-border rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:border-primary/50"
          >
            <option value="all">All Status</option>
            {statuses.map((s) => (
              <option key={s} value={s}>
                {s.charAt(0).toUpperCase() + s.slice(1)}
              </option>
            ))}
          </select>
        </div>

        <div className="ml-auto text-xs text-muted-foreground">
          {filtered.length} of {logs.length} notifications
        </div>
      </div>

      {/* Table */}
      {isLoading ? (
        <div className="flex items-center justify-center py-16">
          <div className="w-8 h-8 border-4 border-border border-t-primary rounded-full animate-spin" />
        </div>
      ) : filtered.length === 0 ? (
        <div className="text-center py-16 bg-card rounded-2xl border border-border/50">
          <Mail className="w-10 h-10 text-muted-foreground mx-auto mb-3" />
          <p className="font-medium">No notifications found</p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-muted-foreground text-xs uppercase tracking-wider border-b border-border/50">
              <tr>
                <th className="text-left p-4">Recipient</th>
                <th className="text-left p-4">Type</th>
                <th className="text-left p-4">Subject</th>
                <th className="text-center p-4">Status</th>
                <th className="text-left p-4">Sent At</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/50">
              {filtered.map((log) => (
                <tr key={log.id} className="hover:bg-secondary/30 transition-colors">
                  <td className="p-4 text-sm font-mono">{log.recipient_email}</td>
                  <td className="p-4 text-sm">
                    <Badge variant="outline">{log.notification_type.replace('_', ' ')}</Badge>
                  </td>
                  <td className="p-4 text-sm text-muted-foreground truncate max-w-xs" title={log.subject}>
                    {log.subject}
                  </td>
                  <td className="p-4 text-center">
                    <Badge className={`${statusBadgeClass(log.status)} border`}>
                      {log.status}
                    </Badge>
                  </td>
                  <td className="p-4 text-xs text-muted-foreground">
                    {log.sent_at
                      ? new Date(log.sent_at).toLocaleString()
                      : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}