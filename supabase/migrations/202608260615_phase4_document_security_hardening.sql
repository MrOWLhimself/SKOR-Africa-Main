revoke execute on function public.register_official_document(text,text,text,text,text,jsonb,jsonb) from public, anon;
grant execute on function public.register_official_document(text,text,text,text,text,jsonb,jsonb) to authenticated;
revoke execute on function public.list_official_documents(text,text,text) from public, anon;
grant execute on function public.list_official_documents(text,text,text) to authenticated;
revoke all on public.official_documents from anon, authenticated;
revoke all on public.document_verification_logs from anon, authenticated;

drop policy if exists official_documents_deny_direct on public.official_documents;
create policy official_documents_deny_direct on public.official_documents for all to anon, authenticated using (false) with check (false);
drop policy if exists document_verification_logs_deny_direct on public.document_verification_logs;
create policy document_verification_logs_deny_direct on public.document_verification_logs for all to anon, authenticated using (false) with check (false);
