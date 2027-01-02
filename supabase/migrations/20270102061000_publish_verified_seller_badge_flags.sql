alter table public.seller_identity_verifications
  add column if not exists document_back_path text;

alter table public.seller_profiles
  add column if not exists identity_verified boolean not null default false;

alter table public.shops
  add column if not exists identity_verified boolean not null default false;

create or replace function public.sync_seller_identity_verification()
returns trigger
language plpgsql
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

drop trigger if exists sync_seller_identity_verification on public.seller_identity_verifications;
create trigger sync_seller_identity_verification
after insert or update of verification_status on public.seller_identity_verifications
for each row execute function public.sync_seller_identity_verification();

create or replace function public.guard_seller_profile_verification_flags()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not public.is_imsiya_admin() then
    if tg_op = 'INSERT' then
      new.approved := false;
      new.identity_verified := false;
    else
      new.approved := old.approved;
      new.identity_verified := old.identity_verified;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists guard_seller_profile_verification_flags on public.seller_profiles;
create trigger guard_seller_profile_verification_flags
before insert or update on public.seller_profiles
for each row execute function public.guard_seller_profile_verification_flags();

create or replace function public.guard_shop_identity_verified_flag()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not public.is_imsiya_admin() then
    if tg_op = 'INSERT' then
      new.identity_verified := false;
    else
      new.identity_verified := old.identity_verified;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists guard_shop_identity_verified_flag on public.shops;
create trigger guard_shop_identity_verified_flag
before insert or update on public.shops
for each row execute function public.guard_shop_identity_verified_flag();
