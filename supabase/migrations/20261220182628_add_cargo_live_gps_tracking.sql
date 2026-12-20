create table if not exists public.cargo_tracking_locations (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null unique references public.cargo_bookings(id) on delete cascade,
  driver_id uuid not null references auth.users(id) on delete cascade,
  latitude double precision not null check (latitude between -90 and 90),
  longitude double precision not null check (longitude between -180 and 180),
  accuracy_m double precision,
  heading double precision,
  speed_mps double precision,
  recorded_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists cargo_tracking_driver_updated_idx
  on public.cargo_tracking_locations(driver_id, updated_at desc);

alter table public.cargo_tracking_locations enable row level security;

grant select, insert, update on public.cargo_tracking_locations to authenticated;

drop policy if exists "Cargo participants can read live location" on public.cargo_tracking_locations;
create policy "Cargo participants can read live location"
on public.cargo_tracking_locations for select to authenticated
using (
  exists (
    select 1 from public.cargo_bookings b
    where b.id = cargo_tracking_locations.booking_id
      and (b.driver_id = (select auth.uid()) or b.customer_id = (select auth.uid()))
  )
);

drop policy if exists "Assigned driver can publish live location" on public.cargo_tracking_locations;
create policy "Assigned driver can publish live location"
on public.cargo_tracking_locations for insert to authenticated
with check (
  driver_id = (select auth.uid())
  and exists (
    select 1 from public.cargo_bookings b
    where b.id = cargo_tracking_locations.booking_id
      and b.driver_id = (select auth.uid())
      and b.status in ('picked_up', 'in_transit')
  )
);

drop policy if exists "Assigned driver can update live location" on public.cargo_tracking_locations;
create policy "Assigned driver can update live location"
on public.cargo_tracking_locations for update to authenticated
using (
  driver_id = (select auth.uid())
  and exists (
    select 1 from public.cargo_bookings b
    where b.id = cargo_tracking_locations.booking_id
      and b.driver_id = (select auth.uid())
      and b.status in ('picked_up', 'in_transit')
  )
)
with check (
  driver_id = (select auth.uid())
  and exists (
    select 1 from public.cargo_bookings b
    where b.id = cargo_tracking_locations.booking_id
      and b.driver_id = (select auth.uid())
      and b.status in ('picked_up', 'in_transit')
  )
);

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'cargo_tracking_locations'
  ) then
    alter publication supabase_realtime add table public.cargo_tracking_locations;
  end if;
end $$;
