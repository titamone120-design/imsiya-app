create or replace function public.guard_seller_profile_verification_flags()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not public.is_imsiya_admin() and pg_trigger_depth() <= 1 then
    if tg_op = 'INSERT' then
      new.approved := false;
    else
      new.approved := old.approved;
    end if;
    new.identity_verified := exists (
      select 1 from public.seller_identity_verifications v
      where v.user_id = new.id and v.verification_status = 'approved'
    );
  end if;
  return new;
end;
$$;

create or replace function public.guard_shop_identity_verified_flag()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not public.is_imsiya_admin() and pg_trigger_depth() <= 1 then
    new.identity_verified := exists (
      select 1 from public.seller_identity_verifications v
      where v.user_id = new.owner_id and v.verification_status = 'approved'
    );
  end if;
  return new;
end;
$$;
