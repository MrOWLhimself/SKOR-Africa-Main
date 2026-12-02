import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { skor } from '@/api/skorClient';
import { useAuth } from '@/lib/AuthContext';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { IdCard, ShieldCheck, ShieldOff, Clock, Search, Users, Edit2, Trophy } from 'lucide-react';
import { toast } from 'sonner';

const safe = (p, f = null) => p.catch(() => f);

export default function IdentityCommandCenter() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [requesting, setRequesting] = useState(false);

  const { data: profiles = [] } = useQuery({
    queryKey: ['identity-profile', user?.id],
    queryFn: () => safe(skor.entities.PlayerProfile.filter({ user_id: user.id }, '-created_date', 1), []),
    enabled: !!user?.id,
  });
  const profile = profiles[0] || null;

  const { data: verRequests = [] } = useQuery({
    queryKey: ['identity-verreq', user?.email],
    queryFn: () => safe(skor.entities.VerificationRequest.filter({ user_email: user.email }, '-created_date', 5), []),
    enabled: !!user?.email,
  });
  const latestReq = verRequests[0] || null;

  const requestVerification = useMutation({
    mutationFn: () => skor.entities.VerificationRequest.create({
      user_email: user.email,
      user_id: user.id,
      full_name: user.full_name || profile?.full_name || '',
      entity_name: user.full_name || profile?.full_name || user.email,
      entity_type: 'player',
      request_type: 'player_identity',
      status: 'pending',
      notes: '',
    }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['identity-verreq', user?.email] });
      toast.success('Verification request submitted!');
      setRequesting(false);
    },
    onError: () => toast.error('Failed to submit verification request'),
  });

  const verStatus = latestReq?.status;
  const isVerified = verStatus === 'approved' || profile?.verification_status === 'verified';
  const isPending = verStatus === 'pending';

  const goals = profile?.career_goals ?? 0;
  const assists = profile?.career_assists ?? 0;
  const apps = profile?.career_appearances ?? 0;
  const uniqueCode = profile?.unique_code || profile?.id?.slice(0, 8).toUpperCase() || '—';

  if (!user) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-16 text-center">
        <IdCard className="w-12 h-12 mx-auto text-muted-foreground mb-4" />
        <h1 className="font-heading text-4xl mb-3">Identity Command</h1>
        <p className="text-muted-foreground mb-6">Sign in to access your Skôr ID and verification status.</p>
        <Button onClick={() => skor.auth.redirectToLogin(window.location.href)}>Sign In</Button>
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto px-4 py-10 space-y-8">
      {/* Header */}
      <div>
        <Badge className="mb-4 bg-primary/10 text-primary hover:bg-primary/10">Identity Infrastructure</Badge>
        <h1 className="font-heading text-5xl sm:text-7xl leading-none">IDENTITY COMMAND</h1>
        <p className="mt-4 max-w-3xl text-muted-foreground">
          Your verified Skôr ID, career record and player identity on the Skôr Africa platform.
        </p>
      </div>

      <div className="grid lg:grid-cols-[1.2fr_0.8fr] gap-6">
        {/* Skôr ID Card */}
        <Card className="overflow-hidden border-primary/20">
          <div className="h-1 bg-gradient-to-r from-primary to-cyan-400" />
          <CardContent className="p-6">
            <div className="flex items-start justify-between mb-6">
              <div>
                <div className="flex items-center gap-2 mb-3">
                  {isVerified ? (
                    <span className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-green-500/15 border border-green-500/30 text-xs font-bold text-green-400">
                      <ShieldCheck className="w-3 h-3" /> VERIFIED
                    </span>
                  ) : isPending ? (
                    <span className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/15 border border-amber-500/30 text-xs font-bold text-amber-400">
                      <Clock className="w-3 h-3" /> PENDING REVIEW
                    </span>
                  ) : (
                    <span className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-secondary border text-xs font-bold text-muted-foreground">
                      <ShieldOff className="w-3 h-3" /> UNVERIFIED
                    </span>
                  )}
                </div>
                <h2 className="font-heading text-4xl leading-none">{profile?.full_name || user.full_name || user.email}</h2>
                <p className="text-muted-foreground mt-1">
                  {profile?.primary_position || 'Player'} · {profile?.current_team || 'Free Agent'}
                </p>
              </div>
              <div className="w-20 h-20 rounded-2xl bg-primary/10 border border-primary/20 overflow-hidden flex items-center justify-center font-heading text-3xl text-primary shrink-0">
                {profile?.photo_url ? (
                  <img src={profile.photo_url} alt={profile.full_name} className="w-full h-full object-cover" />
                ) : (
                  (profile?.full_name || user.full_name || 'P')[0]
                )}
              </div>
            </div>

            {/* Player Code */}
            <div className="flex items-center justify-between bg-secondary rounded-xl px-4 py-3 mb-6">
              <div>
                <p className="text-xs font-bold uppercase tracking-widest text-muted-foreground">Player Code</p>
                <p className="font-heading text-2xl tracking-[0.3em] text-primary">{uniqueCode}</p>
              </div>
              <p className="text-xs font-bold text-muted-foreground">Skôr Africa</p>
            </div>

            {/* Career Stats */}
            <div className="grid grid-cols-3 gap-3">
              {[
                { label: 'Goals', value: goals, color: 'text-primary' },
                { label: 'Assists', value: assists, color: 'text-blue-400' },
                { label: 'Apps', value: apps, color: 'text-foreground' },
              ].map(({ label, value, color }) => (
                <div key={label} className="text-center bg-secondary rounded-xl p-3">
                  <p className={`font-heading text-3xl ${color}`}>{value}</p>
                  <p className="text-xs text-muted-foreground mt-1">{label}</p>
                </div>
              ))}
            </div>

            {/* Actions */}
            <div className="flex gap-3 mt-6">
              {profile?.id && (
                <Button asChild variant="outline" className="flex-1 gap-2">
                  <Link to={`/player?id=${profile.id}`}><Edit2 className="w-4 h-4" /> Edit Profile</Link>
                </Button>
              )}
              <Button asChild variant="outline" className="flex-1 gap-2">
                <Link to="/skor-id"><IdCard className="w-4 h-4" /> Open Skôr ID</Link>
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* Right panel */}
        <div className="space-y-4">
          {/* Verification CTA */}
          <Card>
            <CardHeader>
              <CardTitle className="font-heading flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-primary" /> Verification
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {isVerified ? (
                <div className="text-center py-4">
                  <ShieldCheck className="w-12 h-12 text-green-400 mx-auto mb-2" />
                  <p className="font-semibold">You're Verified</p>
                  <p className="text-sm text-muted-foreground mt-1">Your identity has been confirmed by Skôr Africa.</p>
                </div>
              ) : isPending ? (
                <div className="text-center py-4">
                  <Clock className="w-12 h-12 text-amber-400 mx-auto mb-2" />
                  <p className="font-semibold">Under Review</p>
                  <p className="text-sm text-muted-foreground mt-1">Your verification request is being reviewed. This takes 24-48 hours.</p>
                </div>
              ) : (
                <>
                  <p className="text-sm text-muted-foreground">
                    Get your Skôr Verified badge — visible on your profile, player card and all search results.
                  </p>
                  <ul className="text-sm space-y-1 text-muted-foreground">
                    <li>✓ Verified badge on your profile</li>
                    <li>✓ Priority in scout search</li>
                    <li>✓ Trusted by clubs and organizers</li>
                  </ul>
                  {!profile ? (
                    <div>
                      <p className="text-xs text-amber-400 mb-2">Create a player profile first to request verification.</p>
                      <Button asChild className="w-full"><Link to="/dashboard">Create Profile</Link></Button>
                    </div>
                  ) : (
                    <Button
                      onClick={() => requestVerification.mutate()}
                      disabled={requestVerification.isPending}
                      className="w-full"
                    >
                      {requestVerification.isPending ? 'Submitting...' : 'Request Verification'}
                    </Button>
                  )}
                </>
              )}
            </CardContent>
          </Card>

          {/* Quick links */}
          <Card>
            <CardHeader><CardTitle className="font-heading text-lg">TOOLS</CardTitle></CardHeader>
            <CardContent className="space-y-2">
              {[
                { label: 'Scout Dashboard', to: '/scout-dashboard', icon: Search },
                { label: 'Rankings', to: '/rankings', icon: Trophy },
                { label: 'All Players', to: '/players', icon: Users },
              ].map(({ label, to, icon: Icon }) => (
                <Button key={to} asChild variant="outline" className="w-full justify-start gap-2">
                  <Link to={to}><Icon className="w-4 h-4" /> {label}</Link>
                </Button>
              ))}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}