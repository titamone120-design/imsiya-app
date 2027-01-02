alter table public.seller_identity_verifications
  drop constraint if exists seller_identity_document_path_owner_check,
  drop constraint if exists seller_identity_back_path_owner_check,
  drop constraint if exists seller_identity_national_id_back_required;

alter table public.seller_identity_verifications
  add constraint seller_identity_document_path_owner_check
    check (document_path like user_id::text || '/%'),
  add constraint seller_identity_back_path_owner_check
    check (document_back_path is null or document_back_path like user_id::text || '/%'),
  add constraint seller_identity_national_id_back_required
    check (document_type <> 'national_id' or document_back_path is not null);
