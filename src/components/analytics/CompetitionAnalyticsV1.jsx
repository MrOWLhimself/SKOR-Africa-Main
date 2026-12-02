import React,{useState} from 'react';
import CompetitionAudienceReport from './CompetitionAudienceReport';
import CompetitionSponsorReporting from './CompetitionSponsorReporting';
export default function CompetitionAnalyticsV1({competition,seasons=[],matches=[]}){
 const [days,setDays]=useState(30);
 return <div className="min-w-0 space-y-6"><header><p className="text-xs text-primary">Competition analytics</p><h2 className="mt-1 font-heading text-3xl">Audience and activity</h2><p className="mt-2 text-sm text-muted-foreground">See what attracts visits across your competition and editions, then choose what to test next.</p></header><CompetitionAudienceReport key={competition?.id} competitionId={competition?.id} seasons={seasons} matches={matches} rangeDays={days} onRangeChange={setDays}/><CompetitionSponsorReporting competition={competition} rangeDays={days} onRangeChange={setDays} showAudience={false}/></div>
}
