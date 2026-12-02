import { Link, useLocation } from 'react-router-dom';
import { skor } from '@/api/skorClient';
import { useQuery } from '@tanstack/react-query';
import { isSuperAdmin } from '@/lib/permissionEngine';
import { Home, Trophy } from 'lucide-react';

export default function PageNotFound({}) {
    const location = useLocation();
    const pageName = location.pathname.substring(1);

    const { data: authData, isFetched } = useQuery({
        queryKey: ['user'],
        queryFn: async () => {
            try {
                const user = await skor.auth.me();
                return { user, isAuthenticated: true };
            } catch (error) {
                return { user: null, isAuthenticated: false };
            }
        }
    });

    return (
        <div className="min-h-screen flex items-center justify-center p-6 bg-background relative overflow-hidden">
            {/* faint pitch-line grid, echoes the homepage hero */}
            <div
                className="absolute inset-0 pointer-events-none"
                style={{
                    backgroundImage:
                        'linear-gradient(rgba(191,254,0,0.05) 1px, transparent 1px), linear-gradient(90deg, rgba(191,254,0,0.05) 1px, transparent 1px)',
                    backgroundSize: '48px 48px',
                    maskImage: 'radial-gradient(circle at 50% 35%, black, transparent 70%)',
                    WebkitMaskImage: 'radial-gradient(circle at 50% 35%, black, transparent 70%)',
                }}
            />
            <div
                className="absolute -top-40 left-1/2 -translate-x-1/2 w-[520px] h-[520px] rounded-full pointer-events-none"
                style={{ background: 'radial-gradient(circle, rgba(191,254,0,0.16), transparent 70%)' }}
            />

            <div className="max-w-md w-full relative z-10">
                <div className="text-center space-y-6">
                    <div className="font-heading text-2xl text-primary tracking-widest mb-2">
                        SKÔR AFRICA
                    </div>

                    <span className="inline-block text-[0.7rem] font-bold uppercase tracking-widest text-background bg-primary px-3 py-1 rounded-full">
                        ● Full-time whistle
                    </span>

                    <div className="inline-flex items-baseline gap-2 border border-border bg-card rounded-2xl px-10 py-7">
                        <span className="font-heading text-7xl tracking-wide text-foreground">
                            4<span className="text-primary">0</span>4
                        </span>
                    </div>

                    <div className="space-y-3">
                        <h1 className="font-heading text-3xl tracking-wide">
                            Offside — This Page Doesn't Exist
                        </h1>
                        <p className="text-muted-foreground leading-relaxed">
                            The page{' '}
                            <span className="font-medium text-foreground">"{pageName}"</span>{' '}
                            isn't on the pitch. It may have moved, been renamed, or never kicked off.
                        </p>
                    </div>

                    {isFetched && authData.isAuthenticated && isSuperAdmin(authData.user) && (
                        <div className="mt-6 p-4 bg-secondary/40 rounded-lg border border-border text-left">
                            <div className="flex items-start gap-3">
                                <div className="flex-shrink-0 w-5 h-5 rounded-full bg-primary/20 flex items-center justify-center mt-0.5">
                                    <div className="w-2 h-2 rounded-full bg-primary"></div>
                                </div>
                                <div className="space-y-1">
                                    <p className="text-sm font-medium text-foreground">Admin Note</p>
                                    <p className="text-sm text-muted-foreground leading-relaxed">
                                        This route isn't wired up yet, or the entity it references couldn't be found.
                                    </p>
                                </div>
                            </div>
                        </div>
                    )}

                    <div className="pt-4 flex items-center justify-center gap-3 flex-wrap">
                        <Link
                            to="/"
                            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-bold rounded-lg bg-primary text-primary-foreground hover:opacity-90 transition-opacity"
                        >
                            <Home className="w-4 h-4" />
                            Back to the Stadium
                        </Link>
                        <Link
                            to="/discover"
                            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium rounded-lg border border-border text-foreground hover:bg-secondary/40 transition-colors"
                        >
                            <Trophy className="w-4 h-4" />
                            Explore Competitions
                        </Link>
                    </div>

                    <p className="pt-2 text-xs text-muted-foreground/60">
                        Skôr Africa — The Digital Stadium of African Football
                    </p>
                </div>
            </div>
        </div>
    )
}
