import { supabase } from '@/lib/supabase';
async function call(action,payload={}) {
  const { data, error } = await supabase.functions.invoke('club-os-control-v36',{body:{action,...payload}});
  if (error) throw error;
  if (data?.success === false) throw new Error(data.error || 'Club OS request failed');
  return data?.data;
}
export const clubOS = {
  myClubs:()=>call('my_clubs'),
  createClub:(club)=>call('create_club',{club}),
  overview:(club_id)=>call('overview',{club_id}),
  saveClub:(club_id,patch)=>call('save_club',{club_id,patch}),
  createSquad:(club_id,squad)=>call('create_squad',{club_id,squad}),
  addStaff:(club_id,staff)=>call('add_staff',{club_id,staff}),
  importPlayers:(club_id,squad_id,rows)=>call('import_players',{club_id,squad_id,rows}),
  createExternalCompetition:(club_id,competition)=>call('create_external_competition',{club_id,competition}),
  createExternalMatch:(club_id,match)=>call('create_external_match',{club_id,match}),
  submitVerification:(club_id,request)=>call('submit_verification',{club_id,request}),
  addDocument:(club_id,document)=>call('add_document',{club_id,document}),
  saveSite:(club_id,site)=>call('save_site',{club_id,site}),
  saveModules:(club_id,modules)=>call('save_modules',{club_id,modules}),
};
