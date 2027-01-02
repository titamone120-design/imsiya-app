create or replace function public.guard_seller_profile_verification_flags()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not public.is_imsiya_admin() and pg_trigger_depth() <= 1 then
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

create or replace function public.guard_shop_identity_verified_flag()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not public.is_imsiya_admin() and pg_trigger_depth() <= 1 then
    if tg_op = 'INSERT' then
      new.identity_verified := false;
    else
      new.identity_verified := old.identity_verified;
    end if;
  end if;
  return new;
end;
$$;
