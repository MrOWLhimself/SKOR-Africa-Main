-- Complete official OOU department hierarchy from the University's Colleges & Faculties navigation.
-- Every Department resolves to sport_organizations; existing Computer Science identity is reused.

do $$
declare
 inst uuid;
 faculty_id uuid;
 org uuid;
 unit_id uuid;
 department_slug text;
 rec record;
 created_count integer:=0;
 updated_count integer:=0;
begin
 select id into inst from public.institution_profiles where slug='olabisi-onabanjo-university';
 if inst is null then raise exception 'OOU Institution profile not found'; end if;

 for rec in select * from (values
  ('faculty-of-agricultural-management-and-rural-development','Department of Agricultural Economics and Farm Management',null),
  ('faculty-of-agricultural-management-and-rural-development','Department of Agricultural Extension and Rural Sociology',null),
  ('faculty-of-agricultural-management-and-rural-development','Department of Home Science and Hospitality Management','HHM'),
  ('faculty-of-agricultural-production-and-renewable-resources','Department of Animal Production',null),
  ('faculty-of-agricultural-production-and-renewable-resources','Department of Crop Production',null),
  ('faculty-of-agricultural-production-and-renewable-resources','Department of Fisheries, Forestry and Wildlife Production',null),
  ('faculty-of-engineering','Department of Agricultural Engineering',null),
  ('faculty-of-engineering','Department of Civil Engineering',null),
  ('faculty-of-engineering','Department of Computer Engineering',null),
  ('faculty-of-engineering','Department of Electrical and Electronics Engineering',null),
  ('faculty-of-engineering','Department of Mechanical Engineering',null),
  ('faculty-of-environmental-studies','Department of Architecture',null),
  ('faculty-of-environmental-studies','Department of Building',null),
  ('faculty-of-environmental-studies','Department of Fine and Applied Arts',null),
  ('faculty-of-environmental-studies','Department of Urban and Regional Planning',null),
  ('faculty-of-basic-medical-sciences','Department of Anatomy',null),
  ('faculty-of-basic-medical-sciences','Department of Biochemistry',null),
  ('faculty-of-basic-medical-sciences','Department of Forensic Science',null),
  ('faculty-of-basic-medical-sciences','Department of Nursing Science',null),
  ('faculty-of-basic-medical-sciences','Department of Physiology',null),
  ('faculty-of-basic-clinical-sciences','Department of Chemical Pathology and Immunology',null),
  ('faculty-of-basic-clinical-sciences','Department of Haematology and Blood Transfusion',null),
  ('faculty-of-basic-clinical-sciences','Department of Medical Microbiology and Parasitology',null),
  ('faculty-of-basic-clinical-sciences','Department of Morbid Anatomy and Histopathology',null),
  ('faculty-of-basic-clinical-sciences','Department of Pharmacology and Therapeutics',null),
  ('faculty-of-clinical-sciences','Department of Anaesthesia and Intensive Care',null),
  ('faculty-of-clinical-sciences','Department of Community Medicine and Primary Care',null),
  ('faculty-of-clinical-sciences','Department of Medicine',null),
  ('faculty-of-clinical-sciences','Department of Obstetrics and Gynaecology',null),
  ('faculty-of-clinical-sciences','Department of Paediatrics',null),
  ('faculty-of-clinical-sciences','Department of Radiology',null),
  ('faculty-of-clinical-sciences','Department of Surgery',null),
  ('faculty-of-administration-and-management-sciences','Department of Accounting',null),
  ('faculty-of-administration-and-management-sciences','Department of Banking and Finance',null),
  ('faculty-of-administration-and-management-sciences','Department of Business Administration',null),
  ('faculty-of-administration-and-management-sciences','Department of Cooperative and Rural Development',null),
  ('faculty-of-administration-and-management-sciences','Department of Industrial Relations and Personnel Management','IRPM'),
  ('faculty-of-administration-and-management-sciences','Department of Public Administration',null),
  ('faculty-of-administration-and-management-sciences','Department of Transport Management',null),
  ('faculty-of-arts','Department of English',null),
  ('faculty-of-arts','Department of Foreign Languages',null),
  ('faculty-of-arts','Department of History and Diplomatic Studies',null),
  ('faculty-of-arts','Department of Linguistics and Nigerian Languages',null),
  ('faculty-of-arts','Department of Music',null),
  ('faculty-of-arts','Department of Performing Arts',null),
  ('faculty-of-arts','Department of Philosophy',null),
  ('faculty-of-arts','Department of Religious Studies',null),
  ('faculty-of-education','Department of Arts and Social Sciences Education','ASSED'),
  ('faculty-of-education','Department of Educational Foundations and Counselling',null),
  ('faculty-of-education','Department of Educational Management and Business Studies','EMBS'),
  ('faculty-of-education','Department of Human Kinetics and Health Education',null),
  ('faculty-of-education','Department of Science and Technology Education',null),
  ('faculty-of-law','Department of Business and Industrial Law',null),
  ('faculty-of-law','Department of Jurisprudence and International Law',null),
  ('faculty-of-law','Department of Private Law',null),
  ('faculty-of-law','Department of Public Law',null),
  ('faculty-of-pharmacy','Department of Clinical Pharmacy (Biopharmacy)',null),
  ('faculty-of-pharmacy','Department of Pharmaceutical and Medicinal Chemistry',null),
  ('faculty-of-pharmacy','Department of Pharmaceutical Microbiology',null),
  ('faculty-of-pharmacy','Department of Pharmaceutics and Pharmaceutical Technology',null),
  ('faculty-of-pharmacy','Department of Pharmacognosy',null),
  ('faculty-of-pharmacy','Department of Pharmacology and Toxicology',null),
  ('faculty-of-science','Department of Chemical Sciences',null),
  ('faculty-of-science','Department of Computer Science','Computer Science'),
  ('faculty-of-science','Department of Earth Sciences',null),
  ('faculty-of-science','Department of Mathematical Sciences',null),
  ('faculty-of-science','Department of Microbiology',null),
  ('faculty-of-science','Department of Physics',null),
  ('faculty-of-science','Department of Plant Science',null),
  ('faculty-of-science','Department of Statistics',null),
  ('faculty-of-science','Department of Zoology and Environmental Biology',null),
  ('faculty-of-social-sciences','Department of Economics',null),
  ('faculty-of-social-sciences','Department of Employment Relations and Human Resource Management','ERHRM'),
  ('faculty-of-social-sciences','Department of Geography',null),
  ('faculty-of-social-sciences','Department of Library and Information Science',null),
  ('faculty-of-social-sciences','Department of Mass Communication',null),
  ('faculty-of-social-sciences','Department of Political Science',null),
  ('faculty-of-social-sciences','Department of Psychology',null),
  ('faculty-of-social-sciences','Department of Sociology',null)
 ) v(faculty_slug,department_name,short_name) loop
  select id into faculty_id from public.institution_units
   where institution_id=inst and unit_type='faculty' and slug=rec.faculty_slug and status='active';
  if faculty_id is null then raise exception 'Missing OOU Faculty: %',rec.faculty_slug; end if;
  department_slug:=trim(both '-' from regexp_replace(lower(regexp_replace(rec.department_name,'^Department of ','','i')),'[^a-z0-9]+','-','g'));
  select id,sport_organization_id into unit_id,org from public.institution_units
   where institution_id=inst and unit_type='department' and slug=department_slug;
  if unit_id is not null then
   update public.institution_units set parent_unit_id=faculty_id,name=rec.department_name,
    short_name=coalesce(rec.short_name,short_name),updated_at=now() where id=unit_id;
   update public.sport_organizations set name=rec.department_name,
    short_name=coalesce(rec.short_name,short_name),updated_at=now() where id=org;
   updated_count:=updated_count+1;
  else
   insert into public.sport_organizations(name,short_name,organization_type,city,state,country,status)
    values(rec.department_name,rec.short_name,'department','Ago-Iwoye','Ogun','Nigeria','active') returning id into org;
   insert into public.institution_units(institution_id,parent_unit_id,sport_organization_id,unit_type,name,short_name,slug,status)
    values(inst,faculty_id,org,'department',rec.department_name,rec.short_name,department_slug,'active');
   created_count:=created_count+1;
  end if;
  unit_id:=null; org:=null;
 end loop;

 insert into public.institution_audit_log(institution_id,action,target_type,target_id,new_value,reason)
 values(inst,'oou_departments_official_sync','institution',inst::text,
  jsonb_build_object('official_department_count',79,'created',created_count,'updated',updated_count),
  'Synced from official OOU Colleges & Faculties navigation on 2026-09-16');
end $$;
