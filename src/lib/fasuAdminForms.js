export const fasuModules=[['delegations','Delegations'],['institutions','Universities'],['athletes','Athletes'],['sports','Sports'],['venues','Venues'],['events','Events'],['entries','Event entries'],['schedule','Programme'],['results','Results'],['medals','Medals'],['imports','Import data'],['operators','Operators'],['audit','Audit history']];
const verify=['draft','submitted','verified','rejected'];
export const fasuFields={
 delegations:[['country_name','Country','text',true],['country_code','Country code','text',true],['zone_code','Zone'],['federation_name','Federation'],['head_of_delegation','Head of delegation'],['contact_email','Contact email','email'],['status','Status',['invited','started','submitted','verified','active','withdrawn']]],
 institutions:[['name','University name','text',true],['short_name','Short name'],['delegation_id','Delegation','@delegations'],['country_name','Country','text',true],['city','City'],['logo_url','Logo URL','url'],['verification_status','Review status',verify]],
 athletes:[['full_name','Full name','text',true],['external_id','Athlete reference'],['institution_id','University','@institutions',true],['delegation_id','Delegation','@delegations'],['nationality','Nationality'],['gender','Gender',['male','female','mixed']],['photo_url','Photo URL','url'],['eligibility_status','Eligibility',['pending','eligible','ineligible','withdrawn']],['verification_status','Review status',verify]],
 sports:[['name','Sport name','text',true],['sport_key','Sport URL key','text',true],['engine_key','Scoring engine'],['sort_order','Display order','number'],['active','Show sport publicly','boolean']],
 venues:[['name','Venue name','text',true],['short_name','Short name'],['city','City'],['address','Address'],['timezone','Time zone'],['active','Active venue','boolean']],
 events:[['name','Event name','text',true],['event_key','Event reference','text',true],['sport_id','Sport','@sports',true],['category','Category'],['gender','Gender',['male','female','mixed','open']],['scoring_type','Scoring type',['score','time','distance','points','ranking']],['medal_event','Medal event','boolean']],
 entries:[['event_id','Event','@events',true],['athlete_id','Athlete','@athletes'],['institution_id','University / team','@institutions',true],['team_name','Team name'],['bib_number','Bib number'],['seed','Seed / qualifying mark'],['status','Status']],
 schedule:[['title','Programme title','text',true],['sport_id','Sport','@sports',true],['event_id','Event','@events'],['venue_id','Venue','@venues'],['competition_area','Court / pool / area'],['round_name','Round'],['starts_at','Starts at','datetime-local'],['ends_at','Ends at','datetime-local'],['status','Event status',['scheduled','delayed','live','completed','postponed','cancelled']],['public_status','Public visibility',['draft','published','hidden']]],
 results:[['result_key','Result reference','text',true],['event_id','Event','@events',true],['schedule_item_id','Programme event (optional)','@schedule'],['source_reference','Result sheet / source reference','text',true]],
 operators:[['user_id','SKOR account ID','text',true],['role_key','Role',['fasu_director','fasu_super_admin','games_admin','sport_admin','result_operator','media_operator','skor_technical_admin'],true],['sport_id','Sport scope (optional)','@sports'],['active','Active access','boolean']],
};
const manager=['fasu_super_admin','games_admin','skor_technical_admin'];
export const fasuWriteRoles={delegations:manager,institutions:manager,athletes:[...manager,'sport_admin'],sports:manager,venues:manager,events:[...manager,'sport_admin'],entries:[...manager,'sport_admin','result_operator'],schedule:[...manager,'sport_admin'],results:[...manager,'sport_admin','result_operator'],medals:[...manager,'sport_admin','result_operator'],imports:[...manager,'sport_admin'],operators:['fasu_super_admin']};
export function canManageFasu(user,roles,moduleKey){return Boolean(user&&(['admin','super_admin','platform_admin'].includes(user.app_metadata?.role)||roles.some(r=>r.active!==false&&(fasuWriteRoles[moduleKey]||[]).includes(r.role_key))));}
export const recordName = row => row.name||row.full_name||row.title||row.country_name||row.result_key||row.file_name||row.action||row.user_id||row.id;
export function cleanFasuForm(moduleKey,form){
 const payload={};
 for(const [key,,type,required] of fasuFields[moduleKey]||[]){const value=form[key];if(required&&(value===undefined||value===null||String(value).trim()===''))throw new Error(`Complete ${key.replaceAll('_',' ')}.`);if(value===undefined)continue;
 if(type==='boolean')payload[key]=value===true||value==='true';
 else if(type==='number'){if(value!==''&&!Number.isFinite(Number(value)))throw new Error(`Invalid number for ${key}.`);payload[key]=value===''?0:Number(value);}
 else if(type==='datetime-local'){if(value&&!Number.isFinite(Date.parse(value)))throw new Error('Enter a valid date and time.');payload[key]=value?new Date(value).toISOString():null;}
 else{if(Array.isArray(type)&&value&&!type.includes(value))throw new Error(`Invalid ${key}.`);payload[key]=String(value??'').trim()||null;}
 }
 if(payload.ends_at&&payload.starts_at&&Date.parse(payload.ends_at)<Date.parse(payload.starts_at))throw new Error('End time must be after start time.');
 return payload;
}
// RFC 4180 quoted fields, including commas, newlines and escaped double quotes.
export function parseFasuCsv(text){
 const rows=[];let row=[],field='',quoted=false;
 const source=String(text).replace(/^\uFEFF/,'');
 for(let i=0;i<source.length;i++){const c=source[i];if(c==='"'){if(quoted&&source[i+1]==='"'){field+='"';i++;}else quoted=!quoted;}else if(c===','&&!quoted){row.push(field);field='';}else if((c==='\n'||c==='\r')&&!quoted){if(c==='\r'&&source[i+1]==='\n')i++;row.push(field);if(row.some(v=>v.trim()))rows.push(row);row=[];field='';}else field+=c;}
 if(quoted)throw new Error('A quoted CSV field is not closed.');row.push(field);if(row.some(v=>v.trim()))rows.push(row);
 const headers=(rows.shift()||[]).map(v=>v.trim());if(!headers.length||new Set(headers).size!==headers.length)throw new Error('CSV headers must be present and unique.');
 return rows.map((r,i)=>{if(r.length!==headers.length)throw new Error(`CSV row ${i+2} has the wrong number of columns.`);return Object.fromEntries(headers.map((k,j)=>[k,r[j]]));});
}
export function prepareFasuImport(moduleKey,records,lookups,existing=[]){
 if(!records.length||records.length>500)throw new Error('Choose a CSV with 1 to 500 records.');
 const fields=fasuFields[moduleKey];if(!fields||['operators','results'].includes(moduleKey))throw new Error('This record type uses its own entry workflow.');
 const identityKey={institutions:'name',delegations:'country_code',athletes:'external_id',sports:'sport_key',events:'event_key'}[moduleKey];
 const seen=new Set(existing.map(x=>String(x[identityKey]||'').toLowerCase()).filter(Boolean));
 return records.map((r,i)=>{const data={};for(const [k,,type] of fields){if(!(k in r))continue;let v=r[k];if(typeof type==='string'&&type.startsWith('@')&&v){const match=(lookups[type.slice(1)]||[]).filter(x=>x.id===v||recordName(x).toLowerCase()===v.toLowerCase());if(match.length!==1)throw new Error(`Row ${i+2}: ${k} must match one existing record.`);v=match[0].id;}data[k]=v;}
 const p=cleanFasuForm(moduleKey,data);const identity=identityKey?String(p[identityKey]||'').toLowerCase():'';if(identity&&seen.has(identity))throw new Error(`Row ${i+2}: duplicate ${identityKey}. Edit the existing record instead.`);if(identity)seen.add(identity);
 if(['athletes','institutions'].includes(moduleKey))p.verification_status='draft';if(moduleKey==='athletes')p.eligibility_status='pending';if(moduleKey==='schedule')p.public_status='draft';if(moduleKey==='sports')p.active=false;
 return p;});
}
