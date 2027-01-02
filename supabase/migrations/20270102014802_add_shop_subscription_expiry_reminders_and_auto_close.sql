create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create extension if not exists pg_cron with schema pg_catalog;

create table if not exists public.shop_subscription_notifications (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  subscription_id uuid not null references public.shop_subscriptions(id) on delete cascade,
  owner_id uuid not null,
  notification_type text not null check (notification_type in ('renewal_reminder','subscription_expired')),
  title text not null,
  message text not null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  read_at timestamptz,
  constraint shop_subscription_notifications_once unique (subscription_id, notification_type)
);

alter table public.shop_subscription_notifications enable row level security;
revoke all on public.shop_subscription_notifications from anon, public;
grant select, update on public.shop_subscription_notifications to authenticated;

create policy "Shop owners read their subscription notifications"
on public.shop_subscription_notifications for select to authenticated
using (owner_id = (select auth.uid()));

create policy "Shop owners mark their subscription notifications read"
on public.shop_subscription_notifications for update to authenticated
using (owner_id = (select auth.uid()))
with check (owner_id = (select auth.uid()));

create or replace function private.process_shop_subscription_lifecycle()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  reminders_created integer := 0;
  shops_closed integer := 0;
  expiry_notices_created integer := 0;
begin
  with latest_paid as (
    select distinct on (ss.shop_id)
      ss.id, ss.shop_id, ss.expires_at, sh.owner_id, sh.shop_name
    from public.shop_subscriptions ss
    join public.shops sh on sh.id = ss.shop_id
    where ss.status = 'paid' and coalesce(ss.is_test, false) = false
      and ss.expires_at is not null
    order by ss.shop_id, ss.expires_at desc, ss.created_at desc
  ),
  inserted as (
    insert into public.shop_subscription_notifications
      (shop_id, subscription_id, owner_id, notification_type, title, message, expires_at)
    select lp.shop_id, lp.id, lp.owner_id, 'renewal_reminder',
      'Your shop subscription is expiring soon!',
      'Your $5 monthly subscription for ' || lp.shop_name ||
      ' expires in 5 days. Renew before the expiry date to keep your shop open.',
      lp.expires_at
    from latest_paid lp
    where lp.owner_id is not null and lp.expires_at > now()
      and lp.expires_at <= now() + interval '5 days'
    on conflict (subscription_id, notification_type) do nothing
    returning 1
  )
  select count(*) into reminders_created from inserted;

  with latest_paid as (
    select distinct on (ss.shop_id)
      ss.id, ss.shop_id, ss.expires_at
    from public.shop_subscriptions ss
    where ss.status = 'paid' and coalesce(ss.is_test, false) = false
      and ss.expires_at is not null
    order by ss.shop_id, ss.expires_at desc, ss.created_at desc
  ),
  closed as (
    update public.shops sh set active = false
    from latest_paid lp
    where sh.id = lp.shop_id and sh.active is true and lp.expires_at <= now()
    returning sh.id
  )
  select count(*) into shops_closed from closed;

  with latest_paid as (
    select distinct on (ss.shop_id)
      ss.id, ss.shop_id, ss.expires_at, sh.owner_id, sh.shop_name
    from public.shop_subscriptions ss
    join public.shops sh on sh.id = ss.shop_id
    where ss.status = 'paid' and coalesce(ss.is_test, false) = false
      and ss.expires_at is not null
    order by ss.shop_id, ss.expires_at desc, ss.created_at desc
  ),
  inserted as (
    insert into public.shop_subscription_notifications
      (shop_id, subscription_id, owner_id, notification_type, title, message, expires_at)
    select lp.shop_id, lp.id, lp.owner_id, 'subscription_expired',
      'Your shop subscription has expired',
      'Your $5 monthly subscription for ' || lp.shop_name ||
      ' has expired. Your shop is now closed. Renew to reopen it.',
      lp.expires_at
    from latest_paid lp
    where lp.owner_id is not null and lp.expires_at <= now()
    on conflict (subscription_id, notification_type) do nothing
    returning 1
  )
  select count(*) into expiry_notices_created from inserted;

  return jsonb_build_object(
    'reminders_created', reminders_created,
    'shops_closed', shops_closed,
    'expiry_notices_created', expiry_notices_created
  );
end;
$$;

revoke all on function private.process_shop_subscription_lifecycle() from public, anon, authenticated;

select cron.schedule(
  'imsiya-shop-subscription-lifecycle',
  '0 5 * * *',
  $$select private.process_shop_subscription_lifecycle();$$
);
