create table if not exists public.seller_payout_phone_requests (
  seller_id uuid primary key references auth.users(id) on delete cascade,
  phone text not null,
  status text not null default 'pending' check (status in ('pending','verified','rejected')),
  admin_note text,
  submitted_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint seller_payout_phone_requests_phone_check check (phone ~ '^254[17][0-9]{8}$')
);

alter table public.seller_payout_phone_requests enable row level security;
grant select, insert, update on public.seller_payout_phone_requests to authenticated;

create policy "Sellers read own payout phone request"
on public.seller_payout_phone_requests for select to authenticated
using ((select auth.uid()) = seller_id or public.is_imsiya_admin());

create policy "Sellers submit own payout phone request"
on public.seller_payout_phone_requests for insert to authenticated
with check ((select auth.uid()) = seller_id and status = 'pending');

create policy "Sellers update own pending payout phone request"
on public.seller_payout_phone_requests for update to authenticated
using ((select auth.uid()) = seller_id)
with check ((select auth.uid()) = seller_id and status = 'pending');

create policy "Admins manage payout phone requests"
on public.seller_payout_phone_requests for all to authenticated
using (public.is_imsiya_admin())
with check (public.is_imsiya_admin());
