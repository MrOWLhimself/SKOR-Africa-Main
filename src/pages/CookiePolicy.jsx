import React from "react";
import { SportStaticPage } from "@/components/static/SportStaticPage";

export default function CookiePolicy(){
 return <SportStaticPage eyebrow="LEGAL" title="Cookie Policy" intro="Skôr uses cookies and similar technologies to keep the platform working, secure and measurable." updated="August 2026" sections={[
   {heading:"Essential Technology", paragraphs:["Some cookies or local-storage items are necessary for authentication, security, session continuity and basic platform features. Disabling them may stop parts of Skôr from working correctly."]},
   {heading:"Preferences", paragraphs:["Skôr may remember choices such as session state, interface preferences and other settings so you do not need to repeat them every time you return."]},
   {heading:"Analytics", paragraphs:["Skôr may use analytics technologies to understand page usage, traffic patterns and platform performance. This helps us identify problems and improve the football experience."]},
   {heading:"Your Choices", paragraphs:["Your browser may allow you to block or remove cookies. Some essential functions may be affected when storage technologies are disabled."], list:["See the Privacy Policy for more information about how Skôr handles personal information."]},
 ]} cta={{title:"Read Our Privacy Policy",to:"/privacy",label:"PRIVACY POLICY"}} />
}
