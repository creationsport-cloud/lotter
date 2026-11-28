alter table public.demo_credit_requests
  add column if not exists transfer_time timestamptz,
  add column if not exists proof_path text;

alter table public.demo_credit_requests
  drop constraint if exists demo_credit_requests_deposit_proof_required;
alter table public.demo_credit_requests
  add constraint demo_credit_requests_deposit_proof_required
  check (
    request_type <> 'deposit'
    or (
      transfer_time is not null
      and proof_path is not null
      and proof_path <> ''
      and split_part(proof_path, '/', 1) = user_id::text
    )
  ) not valid;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('deposit-proofs', 'deposit-proofs', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Members upload their own deposit proofs" on storage.objects;
create policy "Members upload their own deposit proofs"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'deposit-proofs'
  and (storage.foldername(name))[1] = (select auth.uid())::text
);

drop policy if exists credit_requests_insert_own_pending on public.demo_credit_requests;
create policy credit_requests_insert_own_pending
on public.demo_credit_requests for insert to authenticated
with check (
  (select auth.uid()) = user_id
  and status = 'pending'
  and (
    request_type <> 'deposit'
    or (
      transfer_time is not null
      and proof_path is not null
      and split_part(proof_path, '/', 1) = user_id::text
    )
  )
);

