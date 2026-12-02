-- Web push (no Firebase) for follower match alerts.
-- * Full-time results go to phones by default; kick-off, goals and half time only when the user turns on
--   "Live match phone alerts" (notification_preferences.push_live, default off).
-- * Only users with an active web push subscription; at most 8 phone alerts per user per 24 hours.
-- * Personal notices (suspension, reminders, rescheduled fixtures, official assignments, man of the match)
--   already include the push channel in communication_triggers and need no change.
alter table public.notification_preferences add column if not exists push_live boolean not null default false;

do $$
declare d text; a text;
begin
 d := pg_get_functiondef('private.follower_match_notice_v156(text,text,text,text)'::regprocedure);
 if position('follower_push' in d)>0 then return; end if;
 a := $q$bool_or(f.notify_telegram) and coalesce(np.telegram,true) telegram,$q$;
 if position(a in d)=0 then raise exception 'pattern 1 not found'; end if;
 d := replace(d, a, a||$q$
   bool_or(coalesce(f.notify_push,true)) and coalesce(np.web_push,true) and (p_kind='fulltime' or coalesce(np.push_live,false)) push,$q$);
 a := $q$group by u.id,u.email,u.email_confirmed_at,np.in_app,np.email,np.telegram$q$;
 if position(a in d)=0 then raise exception 'pattern 2 not found'; end if;
 d := replace(d, a, a||',np.web_push,np.push_live');
 a := $q$ end loop;$q$;
 if (length(d)-length(replace(d,a,'')))/length(a)<>1 then raise exception 'pattern 3 not unique'; end if;
 d := replace(d, a, $q$  if r.push
     and exists(select 1 from public.push_subscriptions s where s.user_id=r.uid and s.is_active and s.provider='webpush')
     and (select count(*) from private.communication_jobs j where j.recipient_user_id=r.uid and j.kind='follower_push' and j.created_at>now()-interval '24 hours' and j.status<>'cancelled')<8 then
   insert into private.communication_jobs(event_key,kind,recipient_user_id,recipient_email,subject,body,action_url)
   values(k||':push','follower_push',r.uid,'',title,body,url) on conflict(event_key) do nothing;
  end if;
 end loop;$q$);
 execute d;
end $$;
