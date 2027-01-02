create or replace function public.sync_seller_identity_verification()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.seller_profiles
  set identity_verified = (new.verification_status = 'approved')
  where id = new.user_id;

  update public.shops
  set identity_verified = (new.verification_status = 'approved')
  where owner_id = new.user_id;

  return new;
end;
$$;

revoke all on function public.sync_seller_identity_verification() from public, anon, authenticated;
