// Paper sheets are partial evidence. Zero-filled aggregate columns are not observations.
export const analysisMetrics = [
  ['shots','Shots'],['shots_on_target','Shots on target'],['key_passes','Key passes'],
  ['big_chances_created','Chances created'],['dribbles_completed','Successful dribbles'],
  ['tackles_won','Tackles won'],['interceptions','Interceptions'],['clearances','Clearances'],
  ['blocks','Blocks'],['goalkeeper_saves','Saves'],['offsides','Offsides'],
  ['crosses_completed','Completed crosses'],['through_balls','Through balls'],
  ['recoveries','Recoveries'],['ground_duels_won','Ground duels won'],['aerial_duels_won','Aerial duels won'],
];
export const analysisSelect = ['id','team_id','player_name','coverage',...analysisMetrics.map(([key])=>key)].join(',');
export function recordedAnalysisRows(records=[]) {
  return records.filter(r=>r.coverage?.post_match_analysis || r.coverage?.paper_sheet_import)
    .flatMap(r=>analysisMetrics.filter(([key])=>Number(r[key])>0).map(([key,label])=>({
      id:`${r.id}:${key}`,team_id:r.team_id,player:r.player_name,statistic:label,count:Number(r[key]),
      reference:r.coverage?.paper_sheet_import?.document_reference||'Post-match entry',
    })));
}
