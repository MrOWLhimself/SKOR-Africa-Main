-- "phone" channel: delivered by WhatsApp when configured, otherwise SMS (Termii), otherwise not sent.
-- (applied in production 2026-11-01; communications-engine v17 resolves "phone" at queue time)
alter table public.communication_queue drop constraint if exists communication_queue_channel_check;
alter table public.communication_queue add constraint communication_queue_channel_check check (channel = any (array['email','telegram','whatsapp','sms','push']));

-- High-value, low-volume notices only (cost control): suspensions, team registration, official assignments.
update public.communication_triggers
   set channels = channels || '["phone"]'::jsonb, updated_at = now()
 where event_key in ('player.suspended','team.registration.received','team.registration.approved','official.match.assigned')
   and not channels ? 'phone';
