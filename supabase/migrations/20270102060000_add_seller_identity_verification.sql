create table if not exists public.seller_identity_verifications (
  user_id uuid primary key references auth.users(id) on delete cascade,
  legal_name text not null check (char_length(trim(legal_name)) between 2 and 160),
  document_type text not null check (document_type in ('national_id', 'passport')),
  document_path text not null,
  verification_status text not null default 'pending'
    check (verification_status in ('pending', 'approved', 'rejected')),
  submitted_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references auth.users(id),
  rejection_reason text
);

alter table public.seller_identity_verifications enable row level security;
revoke all on public.seller_identity_verifications from anon, public;
grant select, insert, update on public.seller_identity_verifications to authenticated;

drop policy if exists "Seller and admins can view identity verification" on public.seller_identity_verifications;
create policy "Seller and admins can view identity verification"
on public.seller_identity_verifications for select to authenticated
using (user_id = (select auth.uid()) or public.is_imsiya_admin());

drop policy if exists "Seller can submit own identity verification" on public.seller_identity_verifications;
create policy "Seller can submit own identity verification"
on public.seller_identity_verifications for insert to authenticated
with check (user_id = (select auth.uid()));

drop policy if exists "Seller and admins can update identity verification" on public.seller_identity_verifications;
create policy "Seller and admins can update identity verification"
on public.seller_identity_verifications for update to authenticated
using (user_id = (select auth.uid()) or public.is_imsiya_admin())
with check (user_id = (select auth.uid()) or public.is_imsiya_admin());

create or replace function public.guard_seller_identity_verification()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not public.is_imsiya_admin() then
    new.verification_status := 'pending';
    new.reviewed_at := null;
    new.reviewed_by := null;
    new.rejection_reason := null;
    if tg_op = 'INSERT' then
      new.submitted_at := now();
    else
      new.submitted_at := old.submitted_at;
    end if;
  else
    if new.verification_status not in ('pending', 'approved', 'rejected') then
      raise exception 'Invalid identity verification status.';
    end if;
    if new.verification_status = 'pending' then
      new.reviewed_at := null;
      new.reviewed_by := null;
    else
      new.reviewed_at := coalesce(new.reviewed_at, now());
      new.reviewed_by := coalesce(new.reviewed_by, auth.uid());
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists guard_seller_identity_verification on public.seller_identity_verifications;
create trigger guard_seller_identity_verification
before insert or update on public.seller_identity_verifications
for each row execute function public.guard_seller_identity_verification();

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('seller-identity-documents', 'seller-identity-documents', false, 5242880,
        array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
set public = false, file_size_limit = 5242880,
    allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];

drop policy if exists "Sellers upload own identity documents" on storage.objects;
create policy "Sellers upload own identity documents"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'seller-identity-documents'
  and (storage.foldername(name))[1] = (select auth.uid())::text
);

drop policy if exists "Sellers and admins view identity documents" on storage.objects;
create policy "Sellers and admins view identity documents"
on storage.objects for select to authenticated
using (
  bucket_id = 'seller-identity-documents'
  and (
    (storage.foldername(name))[1] = (select auth.uid())::text
    or public.is_imsiya_admin()
  )
);

drop policy if exists "Sellers delete own identity documents" on storage.objects;
create policy "Sellers delete own identity documents"
on storage.objects for delete to authenticated
using (
  bucket_id = 'seller-identity-documents'
  and (storage.foldername(name))[1] = (select auth.uid())::text
);

create or replace function public.admin_approve_seller(p_seller_id uuid)
returns boolean
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_activated boolean := false;
begin
  if auth.uid() is null or not public.is_imsiya_admin() then
    raise exception 'Only an IMSIYA administrator can approve sellers.';
  end if;

  if not exists (
    select 1 from public.seller_identity_verifications v
    where v.user_id = p_seller_id and v.verification_status = 'approved'
  ) then
    raise exception 'Seller identity verification must be approved first.';
  end if;

  update public.seller_profiles
  set approved = true
  where id = p_seller_id;

  if not found then
    raise exception 'Seller application not found.';
  end if;

  update public.shops s
  set active = true
  where s.owner_id = p_seller_id
    and exists (
      select 1
      from public.shop_subscriptions ss
      where ss.shop_id = s.id
        and ss.status = 'paid'
        and ss.expires_at > now()
    );

  v_activated := found;
  return v_activated;
end;
$$;
