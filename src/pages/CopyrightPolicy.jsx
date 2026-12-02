import React from "react";
import { SportStaticPage } from "@/components/static/SportStaticPage";

export default function CopyrightPolicy(){
 return <SportStaticPage eyebrow="CONTENT" title="Copyright & Content Policy" intro="Football is visual. Skôr respects the people and organizations that own the photographs, videos, logos, graphics and media that tell the story of the game." updated="August 2026" sections={[
   {heading:"Your Rights", paragraphs:["Only upload or submit content that you own, have permission to use, or are otherwise legally authorized to publish."]},
   {heading:"Club & Competition Marks", paragraphs:["Club logos, competition marks, sponsor branding and third-party trademarks remain the property of their respective owners. Their appearance on Skôr does not transfer ownership to Skôr."]},
   {heading:"User Uploads", paragraphs:["When you submit content to Skôr, you allow Skôr to store, process and display it as necessary to operate, distribute and promote the relevant football page, competition or service. You retain ownership of content that you own."]},
   {heading:"Media & Match Content", paragraphs:["Photographs, clips and match media may be associated with public football records. Organizers and contributors should confirm they hold the necessary rights before publishing media on the platform."]},
   {heading:"Copyright Complaints", paragraphs:["If you believe protected material has been used on Skôr without authorization, contact us with enough detail to identify the work and the Skôr page involved."], list:["Your name and contact information","The copyrighted work","The page or media item where it appears","Evidence of ownership or authority","The action you are requesting"]},
   {heading:"Review", paragraphs:["Skôr may remove or temporarily restrict disputed material while reviewing a credible rights complaint."]},
 ]} cta={{title:"Report A Rights Issue",text:"Use our Contact page and identify the content clearly.",to:"/contact",label:"CONTACT SKÔR"}} />
}
