import React from "react";
import { SportStaticPage } from "@/components/static/SportStaticPage";

export default function OrganizerTerms(){
 return <SportStaticPage eyebrow="ORGANIZERS" title="Organizer Terms" intro="These terms apply when an individual or organization uses Skôr to operate or publish a football competition." updated="August 2026" sections={[
   {heading:"Authority", paragraphs:["By creating or managing a competition on Skôr, you confirm that you are authorized to operate the competition or have permission from the relevant organization."], list:["Do not claim ownership of a competition you do not control.","Keep organizer account access secure."]},
   {heading:"Your Data Responsibility", paragraphs:["Organizers are responsible for the accuracy of sporting data they enter or approve."], list:["Registered teams and players","Fixtures and results","Match events and disciplinary records","Standings and competition rules","Awards, honours and historical records"]},
   {heading:"Moderators & Officials", paragraphs:["Organizers may grant approved users permission to assist with competition management. You are responsible for deciding who receives access and for removing access when it is no longer appropriate."], list:["Skôr may retain audit records showing who performed important actions."]},
   {heading:"Telegram Match Centre", paragraphs:["Authorized organizers may manage supported match data through the Skôr Telegram Match Centre. Telegram actions performed by a linked organizer account are treated as organizer actions on Skôr."]},
   {heading:"Data Integrity", paragraphs:["Organizers must not deliberately alter scores, statistics, player records or disciplinary information for fraudulent purposes. Skôr may investigate suspicious activity and restrict organizer privileges where necessary."]},
   {heading:"Player Information", paragraphs:["Only submit player information you are authorized to publish. Take additional care with youth players and information involving minors."]},
   {heading:"Competition Disputes", paragraphs:["Skôr provides technology and digital sports infrastructure. Unless separately agreed, Skôr is not the governing body, disciplinary panel or appeals committee for a competition. Sporting disputes remain primarily with the relevant competition authority."]},
   {heading:"Historical Records", paragraphs:["Completed competition information may become part of Skôr's historical football database. Reliable corrections may still be made after completion where appropriate evidence supports them."]},
 ]} cta={{title:"General Platform Terms",to:"/terms",label:"READ TERMS"}} />
}
