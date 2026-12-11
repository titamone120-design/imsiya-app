drop policy if exists "Admins can update order tracking status" on public.orders;

create policy "Order participants can update tracking status"
on public.orders
for update
to authenticated
using (
  public.is_imsiya_admin()
  or (
    private.seller_owns_order(id)
    and payment_status = 'paid'
    and status in ('pending', 'processing')
  )
  or (
    customer_id = (select auth.uid())
    and payment_status = 'paid'
    and status = 'shipped'
  )
)
with check (
  public.is_imsiya_admin()
  or (
    private.seller_owns_order(id)
    and payment_status = 'paid'
    and status in ('processing', 'shipped')
  )
  or (
    customer_id = (select auth.uid())
    and payment_status = 'paid'
    and status = 'delivered'
  )
);

revoke update on table public.orders from anon, authenticated;
grant update (status) on table public.orders to authenticated;

create or replace function private.enforce_order_tracking_transition()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if new.status is not distinct from old.status then
    return new;
  end if;

  if new.payment_status <> 'paid' then
    raise exception 'Only paid orders can move through delivery tracking';
  end if;

  if public.is_imsiya_admin() then
    return new;
  end if;

  if private.seller_owns_order(old.id)
     and (
       (old.status = 'pending' and new.status = 'processing')
       or (old.status = 'processing' and new.status = 'shipped')
     ) then
    return new;
  end if;

  if old.customer_id = (select auth.uid())
     and old.status = 'shipped'
     and new.status = 'delivered' then
    return new;
  end if;

  raise exception 'Invalid order tracking transition for this account';
end;
$$;

drop trigger if exists enforce_order_tracking_transition on public.orders;
create trigger enforce_order_tracking_transition
before update of status on public.orders
for each row
execute function private.enforce_order_tracking_transition();
