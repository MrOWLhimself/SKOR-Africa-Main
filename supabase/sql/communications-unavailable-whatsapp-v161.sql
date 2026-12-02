set lock_timeout='5s';set statement_timeout='30s';
-- WhatsApp remains unavailable. Preserve historic delivery evidence and stop retries for unavailable delivery.
update public.communication_triggers set channels=channels-'whatsapp',updated_at=now() where channels ? 'whatsapp';
update public.communication_queue set status='skipped',locked_at=null,error='WhatsApp channel is not available',updated_at=now() where channel='whatsapp' and status in('pending','failed') and (error is null or error like '%WhatsApp Cloud API is not configured%');
