create table if not exists public.seller_payout_channels (
  seller_id uuid primary key references auth.users(id) on delete cascade,
  phone text not null,
  cyzora_channel_id text not null unique,
  status text not null default 'verified' check (status in ('verified','disabled')),
  verified_by uuid references auth.users(id),
  verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint seller_payout_channels_phone_check check (phone ~ '^254[17][0-9]{8}$'),
  constraint seller_payout_channels_channel_id_check check (length(cyzora_channel_id) between 4 and 100)
);

alter table public.seller_payout_channels enable row level security;

drop policy if exists "Seller payout channels visible to owner and admins" on public.seller_payout_channels;
create policy "Seller payout channels visible to owner and admins"
on public.seller_payout_channels for select to authenticated
using (seller_id = (select auth.uid()) or public.is_imsiya_admin());

drop policy if exists "Admins manage seller payout channels" on public.seller_payout_channels;
create policy "Admins manage seller payout channels"
on public.seller_payout_channels for all to authenticated
using (public.is_imsiya_admin())
with check (public.is_imsiya_admin());

create index if not exists seller_payout_channels_status_idx
on public.seller_payout_channels(status);
