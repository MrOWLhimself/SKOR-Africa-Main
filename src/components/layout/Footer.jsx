import { SPORT_ENGINES } from '@/data/sportEngines';
import React from "react";
import { Link } from "react-router-dom";
import { MessageCircle, Download } from "lucide-react";
import SocialLinks from "@/components/brand/SocialLinks";

function SkorLogo({ size = 24 }) {
  return (
    <svg version="1.0" xmlns="http://www.w3.org/2000/svg" width={size} height={size} viewBox="0 0 600 600" preserveAspectRatio="xMidYMid meet" aria-label="Skôr Africa logo">
      <g fill="#BFFE00">
        <path d="M247.2 484.8 l-18.3 -19.2 3.8 -3.7 c2.1 -2 22.5 -21.6 45.3 -43.4 22.8 -21.8 41.6 -40.1 41.8 -40.6 0.3 -0.8 -45.3 -51 -47 -51.7 -0.4 -0.2 -20.3 18.5 -44.3 41.5 -23.9 23 -44 41.8 -44.5 41.8 -0.6 0 -9.1 -8.5 -19.1 -18.9 -17.3 -18.1 -18 -19 -16.2 -20.6 1 -0.9 29.6 -28.3 63.5 -60.9 53.3 -51 62 -59 63.7 -58.2 1.8 1 11.5 11.4 81.4 87.6 l38.5 42 -9.1 8.5 c-11.1 10.3 -16.8 15.6 -74.6 71 -24.9 23.9 -45.6 43.6 -46 43.7 -0.3 0.2 -8.8 -8.3 -18.9 -18.9z" />
        <path d="M343.6 271.1 c-43.6 -47.9 -66 -72.1 -66.7 -71.9 -0.6 0.3 -55.8 53 -79 75.5 l-9.5 9.3 -18.6 -19.3 -18.6 -19.3 63.6 -60.9 c38.3 -36.7 64.2 -60.9 65.1 -60.7 0.9 0.2 2.7 1.6 4.1 3.1 9.2 10.3 79.2 86.1 80 86.6 0.5 0.3 20.4 -17.1 44.2 -38.6 23.8 -21.6 44.3 -40 45.4 -41.1 l2.2 -1.9 17.9 19.7 18 19.7 -43.1 39.1 c-23.7 21.4 -52.8 47.8 -64.6 58.6 -11.8 10.8 -21.9 19.9 -22.5 20.2 -0.5 0.3 -8.6 -7.8 -17.9 -18.1z" />
      </g>
      <g fill="#ffffff">
        <path d="M122.5 445.2 c-2.3 -1.1 -5.9 -4 -8.1 -6.5 -6.8 -7.7 -8.1 -16.4 -4 -25.3 6 -12.8 20.5 -18 32.7 -11.6 17 8.8 17.9 31.2 1.7 41.9 -5.5 3.7 -16.2 4.4 -22.3 1.5z" />
        <path d="M328.5 139.7 c-9.3 -4.5 -14.5 -12.3 -14.5 -21.5 0 -25.8 33.3 -34.1 45.2 -11.3 4.6 8.8 3.5 18.6 -3 26.1 -7.1 8.4 -18.6 11.1 -27.7 6.7z" />
      </g>
    </svg>
  );
}

const linkClass = "block text-xs text-white/45 hover:text-[#BFFE00] transition-colors";

export default function Footer({hideWaug = false}) {
  return (
    <footer className="border-t border-white/10 bg-[#090C10] mt-16 px-4 py-12">
      <div className="max-w-7xl mx-auto">
        <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-[1.25fr_repeat(5,1fr)] mb-10">
          <div>
            <div className="flex items-center gap-2 mb-4">
              <SkorLogo />
              <span className="font-heading text-2xl tracking-wide">SKÔR AFRICA</span>
            </div>
            <p className="text-xs text-white/45 leading-6 max-w-xs">Sports data and digital infrastructure for African competitions, clubs, academies, athletes, media and fans.</p>
            <a href="https://whatsapp.com/channel/0029Vb8dT5O7T8be1i1YDk2I" target="_blank" rel="noreferrer" className="mt-5 inline-flex items-center gap-2 rounded-full bg-[#25D366] px-4 py-2.5 text-[11px] font-black !text-black hover:opacity-90">
              <MessageCircle className="w-4 h-4" /> JOIN WHATSAPP CHANNEL
            </a>
            <Link to="/app" className="mt-3 flex w-fit items-center gap-2 rounded-full border border-[#BFFE00]/40 px-4 py-2.5 text-[11px] font-black tracking-wide text-[#BFFE00] hover:bg-[#BFFE00]/10">
              <Download className="w-4 h-4" /> GET THE SKOR APP
            </Link>
            <p className="text-xs text-white/60 mt-4">Instagram · TikTok · Facebook · X</p>
            <p className="text-xs font-bold text-white mt-1">@skor.africa</p>
          </div>

          <div>
            <h4 className="font-heading text-sm mb-4 text-white/65 tracking-widest">PLATFORM</h4>
            <div className="space-y-2.5">
              {!hideWaug && <Link to="/waug2026" className="block text-xs font-bold text-[#BFFE00]">WAUG 2026</Link>}
              <Link to="/fasu" className={linkClass}>FASU Games</Link>
              <Link to="/discover" className={linkClass}>Competitions</Link>
              <Link to="/how-it-works" className={linkClass}>How it works</Link>
              <Link to="/platform" className={linkClass}>What SKOR can do</Link>
              <Link to="/players" className={linkClass}>Players</Link>
              <Link to="/clubs" className={linkClass}>Clubs</Link>
              <Link to="/rankings" className={linkClass}>Rankings</Link>
              <Link to="/news" className={linkClass}>Newsroom</Link>
              <Link to="/fan-zone" className={linkClass}>Fan Zone</Link>
            </div>
          </div>

          <div>
            <h4 className="font-heading text-sm mb-4 text-white/65 tracking-widest">SPORTS</h4>
            <div className="space-y-2.5">
              {SPORT_ENGINES.map((s) => <Link key={s.slug} to={`/sports/${s.slug}`} className={linkClass}>{s.name}</Link>)}
              <Link to="/sports" className="block text-xs font-bold text-[#BFFE00]">All sports</Link>
              <Link to="/demo" className="block text-xs font-bold text-[#BFFE00]">See a demo</Link>
            </div>
          </div>

          <div>
            <h4 className="font-heading text-sm mb-4 text-white/65 tracking-widest">COMPANY</h4>
            <div className="space-y-2.5">
              <Link to="/about" className={linkClass}>About Skôr</Link>
              <Link to="/case-studies" className={linkClass}>Case studies</Link>
              <Link to="/ambassadors" className={linkClass}>SKOR Ambassadors</Link>
              <Link to="/plans" className={linkClass}>Free and Premium</Link>
              <Link to="/pricing" className={linkClass}>Organiser pricing</Link>
              <Link to="/contact" className={linkClass}>Contact</Link>
              <Link to="/partnerships" className={linkClass}>Sponsors & Partners</Link>
              <Link to="/sponsor-portal" className={linkClass}>Sponsor reporting portal</Link>
              <Link to="/scout" className={linkClass}>For Scouts</Link>
            </div>
          </div>

          <div>
            <h4 className="font-heading text-sm mb-4 text-white/65 tracking-widest">SUPPORT</h4>
            <div className="space-y-2.5">
              <Link to="/help" className={linkClass}>Help Centre</Link>
              <Link to="/widgets" className={linkClass}>Widgets for your site</Link>
              <Link to="/developers" className={linkClass}>Developers</Link>
              <Link to="/records" className={linkClass}>Records</Link>
              <Link to="/news/reports" className={linkClass}>Competition Reports</Link>
              <Link to="/write-for-skor" className={linkClass}>Write for SKOR</Link>
              <Link to="/campus-reps" className={linkClass}>Campus Reps</Link>
              <Link to="/editorial-policy" className={linkClass}>Editorial Standards</Link>
              <Link to="/report-error" className={linkClass}>Report an Error</Link>
              <Link to="/community-guidelines" className={linkClass}>Community Guidelines</Link>
            </div>
          </div>

          <div>
            <h4 className="font-heading text-sm mb-4 text-white/65 tracking-widest">LEGAL</h4>
            <div className="space-y-2.5">
              <Link to="/terms" className={linkClass}>Terms & Conditions</Link>
              <Link to="/privacy" className={linkClass}>Privacy Policy</Link>
              <Link to="/cookies" className={linkClass}>Cookie Policy</Link>
              <Link to="/organizer-terms" className={linkClass}>Organizer Terms</Link>
              <Link to="/copyright" className={linkClass}>Copyright & Content</Link>
            </div>
          </div>
        </div>

        <div className="pt-6 border-t border-white/8 flex flex-col sm:flex-row gap-4 sm:items-center sm:justify-between text-[11px] text-white/60">
          <div className="flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-5">
            <p>© 2026 Skôr Africa. Every Match. Every Player. Every Story.</p>
            <SocialLinks className="flex items-center gap-1 [--social-cut:#0b0b0b]" linkClassName="inline-flex h-11 w-11 items-center justify-center rounded-full text-white/70 hover:text-[#BFFE00] hover:bg-white/5 transition-colors" />
          </div>
          <div className="flex flex-wrap gap-4">
            <Link to="/privacy" className="hover:text-white">Privacy</Link>
            <Link to="/terms" className="hover:text-white">Terms</Link>
            <Link to="/cookies" className="hover:text-white">Cookies</Link>
            <button type="button" onClick={()=>window.dispatchEvent(new Event("skor:open-cookie-settings"))} className="hover:text-white">Cookie settings</button>
          </div>
        </div>
      </div>
    </footer>
  );
}
