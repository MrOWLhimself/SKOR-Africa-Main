export const activeStatuses=['Open','open','Live','live','Active','active','Upcoming','upcoming','Scheduled','scheduled','In Progress','in_progress','Ongoing','ongoing','Published','published'];
export const pastStatuses=['Ended','ended','Completed','completed','Finished','finished','Archived','archived','Closed','closed'];
export async function editionPage(db,mode='active',page=0){
 const archive=mode==='past',size=7,offset=Math.max(0,Math.min(1000,Number(page)||0))*size,statuses=archive?pastStatuses:activeStatuses;
 const [t,g]=await Promise.all([
  db.from('tournaments').select('id,name,status,sport').eq('is_public',true).in('status',statuses).order('created_at',{ascending:false}).order('id').range(offset,offset+size),
  page===0?db.from('multi_sport_games').select('id,name,status,slug').eq('is_public',true).in('status',statuses).order('start_date',{ascending:false}).limit(20):Promise.resolve({data:[],error:null})
 ]);
 if(t.error)throw t.error;if(g.error)throw g.error;
 return {rows:[...(g.data||[]).map(r=>({...r,kind:'game'})),...(t.data||[]).slice(0,size).map(r=>({...r,kind:'tournament'}))],hasNext:(t.data||[]).length>size,mode:archive?'past':'active',page:Math.max(0,Number(page)||0)};
}
export function gameDestination(slug){return slug==='waug-2026'?'/waug2026':slug==='gatig-2026'?'/gatig':`/games/${encodeURIComponent(slug)}`;}
