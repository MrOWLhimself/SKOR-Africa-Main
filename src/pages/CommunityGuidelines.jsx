import React from "react";
import { SportStaticPage } from "@/components/static/SportStaticPage";

export default function CommunityGuidelines(){
  return <SportStaticPage eyebrow="COMMUNITY" title="Protect The Game. Respect The People In It." intro="Football should be competitive. The community around it should still be respectful." sections={[
    {heading:"Respect The Game", paragraphs:["Disagreement is part of football. Abuse is not. Criticise performances, tactics and decisions without attacking people."], list:["No hate or discrimination based on race, ethnicity, nationality, religion, gender, disability or other protected characteristics.","No threats, intimidation or targeted harassment."]},
    {heading:"No Impersonation", paragraphs:["Do not pretend to be a player, club, organizer, referee, scout, sponsor or Skôr representative. Profiles and identities used to deceive people may be restricted or removed."]},
    {heading:"Data Integrity", paragraphs:["Do not deliberately submit false results, player statistics, disciplinary records, awards or competition information."], list:["Attempts to manipulate match records can lead to account suspension.","Fraudulent voting, bots or automated manipulation are prohibited."]},
    {heading:"Appropriate Content", paragraphs:["Only publish content that belongs in a football community and that you have the right to share."], list:["No illegal material.","No explicit sexual content.","No stolen private information.","No copyrighted material you are not authorized to use.","Violent or disturbing media must have a legitimate football or news context."]},
    {heading:"Reporting", paragraphs:["Use Skôr reporting tools or the Contact page when you see content or behaviour that breaches these guidelines."], list:["Skôr may remove content, restrict features, suspend accounts or permanently remove accounts depending on severity."]},
  ]} cta={{title:"See incorrect football data?",text:"Use the dedicated data correction process rather than arguing in comments.",to:"/report-error",label:"REPORT AN ERROR"}} />;
}
