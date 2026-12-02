import React from "react";
import { Link } from "react-router-dom";
import { SportStaticPage } from "@/components/static/SportStaticPage";

const faqs = [
  ["What is Skôr Africa?", "Skôr Africa is a digital football platform for managing competitions, documenting players and clubs, publishing scores, statistics, standings and football stories."],
  ["Do I need an account to use Skôr?", "No. Public competitions, fixtures, results, tables, player information and media can be read without an account. Organizer tools, profile claims, predictions, voting and other personal features may require sign-in."],
  ["How do I create a competition?", "Create an account, open your organizer dashboard and choose Create Competition. You can then configure teams, players, competition format, fixtures, standings and match operations."],
  ["Can Skôr manage a full football league?", "Yes. Skôr supports league, knockout and multi-stage competition structures, with fixtures, players, match events, tables, statistics and competition history."],
  ["Can I update matches from Telegram?", "Yes. An authorized organizer can link Telegram from Tournament Settings and use the Organizer Match Centre to start a match, record goals and cards, manage substitutions, set full time, penalties and Man of the Match."],
  ["Can supporters receive Telegram updates?", "Yes. Supporters can follow competitions and selected teams and receive supported updates such as reminders, goals, full-time results and standings changes."],
  ["How do I claim my player profile?", "Open the player profile and use the claim option where available. Skôr may request information to confirm identity before transferring control of the profile."],
  ["My statistics are wrong. What should I do?", "Use the Report an Error page and provide the correct information together with any useful evidence such as an official result, match sheet, video, photograph or organizer confirmation."],
  ["Can organizers edit completed results?", "Authorized organizers can correct records where necessary. Important changes may be retained in the Skôr audit trail for accountability."],
  ["Does Skôr guarantee scouting or recruitment?", "No. Skôr can improve player visibility through verified profiles, competition records and statistics, but recruitment decisions remain with clubs, scouts and football organizations."],
  ["Can clubs have permanent profiles?", "Yes. Club pages can preserve competition history, players, results, honours and other football records over time."],
  ["Can brands work with Skôr?", "Yes. Sponsorship, advertising and competition partnerships can be explored through the Contact page and Sponsor Portal."],
];

export default function HelpCentre() {
  return (
    <SportStaticPage eyebrow="HELP CENTRE" title="Know The Platform. Stay In The Game." intro="Quick answers for supporters, players, clubs and competition organizers." cta={{title:"Still need help?", text:"Contact the Skôr team or report incorrect football data.", to:"/contact", label:"CONTACT SKÔR"}}>
      <div className="space-y-4">
        {faqs.map(([q,a],i)=>(
          <details key={q} className="group rounded-xl border border-white/10 bg-white/[0.02] px-5 sm:px-6 py-5">
            <summary className="cursor-pointer list-none flex items-center justify-between gap-4 font-heading text-xl sm:text-2xl uppercase tracking-wide">
              <span><span className="text-[#BFFE00] mr-3 text-sm align-middle">{String(i+1).padStart(2,"0")}</span>{q}</span>
              <span className="text-[#BFFE00] text-xl group-open:rotate-45 transition-transform">+</span>
            </summary>
            <p className="pt-4 text-sm sm:text-base leading-7 text-white/58 max-w-3xl">{a}</p>
          </details>
        ))}
        <div className="pt-5 text-sm text-white/45">For data corrections, go directly to <Link className="text-[#BFFE00] hover:underline" to="/report-error">Report an Error</Link>.</div>
      </div>
    </SportStaticPage>
  );
}
