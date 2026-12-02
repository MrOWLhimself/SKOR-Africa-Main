import React from "react";
import { SportStaticPage } from "@/components/static/SportStaticPage";

export default function ReportError(){
  return <SportStaticPage eyebrow="DATA INTEGRITY" title="Football Records Matter." intro="If a record on Skôr is wrong, help us correct it with clear information and reliable evidence." sections={[
    {heading:"What You Can Report", list:["Match scores and penalty shootouts","Goal scorers and assists","Yellow and red cards","Player names and photographs","Team or club information","Fixtures and league tables","Competition history and trophy records","Player statistics","Man of the Match records","Duplicate or incorrectly linked profiles"]},
    {heading:"Useful Evidence", paragraphs:["The more reliable the evidence, the easier it is to review a correction."], list:["Official match sheet","Competition or organizer announcement","Match video or photograph","Screenshot of an official publication","Confirmation from an authorized organizer or club representative"]},
    {heading:"What Happens Next", paragraphs:["Skôr may compare your report with existing records and contact the relevant organizer before making a material change. Historical or official competition records may require stronger verification."], list:["Not every report produces an immediate edit.","Significant changes may remain visible in the audit history."]},
    {heading:"Deliberate Manipulation", paragraphs:["If you believe someone is intentionally changing sporting records for fraudulent purposes, state this clearly when contacting Skôr. Serious cases may be investigated through organizer permissions and platform audit records."]},
  ]} cta={{title:"Submit Your Evidence",text:"Send the details through an official @skor.africa social channel. Include the competition, match or profile and the exact correction required.",to:"/contact",label:"CONTACT SKÔR"}} />;
}
