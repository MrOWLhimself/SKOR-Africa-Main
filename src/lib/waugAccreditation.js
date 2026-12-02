// Organiser's final accredited list, confirmed 10 October 2026.
export const WAUG_ACCREDITED_IDS=new Set([
'37f744e5-157f-4323-9e51-960b2e1dd9dd','217c9081-4220-48af-acca-6a406921784e','bdd61714-cece-4a0b-ae68-45cf562e76a4','0e64f731-d411-4060-86b0-61fee1dd389e','44c8a057-abed-4acb-b7a7-1e437e760138','22d38cc4-cfdc-52b1-b008-0444e89a1232','2390de30-dddb-467b-ad7b-4181f4d05cac','7cf80867-7d47-444a-b1c3-1fb6e93c47c4','87f20c7d-c1ec-403f-9ced-450b61017b35','f2e3c926-346b-44e7-9cae-a726c966dfad','cd1d761a-8d66-4869-8ddc-992adc3c26e7','7dc87b62-e163-42b0-bb2d-4d108b2676a2','b7436af8-81bf-467d-92f0-a2a99b1b42ff','8b466f5b-b37c-474e-adb9-f944fc0b8dc7','b07431d0-9971-44a5-a815-7e44bd25dadf','8d20b470-2f7f-4ea2-a95e-6531181ac57a','1395f2e2-6bd0-4620-8f83-4e8a0596449f','67325183-f9b2-402a-bb54-a7f7b24470aa','5ba65b1d-4168-400a-ba45-8b7a6cad20ae','aeba8c1f-d02f-4d96-bf1f-04b03bce4f7d','ba8bf6ca-f14a-41b6-a135-897ac76b88a5','d0227ccc-d9b9-425c-8d80-ee93db1931eb','9dca13d5-34c4-4109-9bb5-80536eae0bb3'
]);
export function accreditedUniversities(rows=[]){return rows.filter(r=>WAUG_ACCREDITED_IDS.has(r.id));}
export function publicAccreditation(section,data){
 if(!data)return data;
 if(section==='institutions'){const rows=accreditedUniversities(data.rows);return {...data,rows,total:rows.length};}
 if(section==='lookup'||section==='home')return {...data,institutions:accreditedUniversities(data.institutions),...(data.counts?{counts:{...data.counts,institutions:WAUG_ACCREDITED_IDS.size}}:{})};
 return data;
}
