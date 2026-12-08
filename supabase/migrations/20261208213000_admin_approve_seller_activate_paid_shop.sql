create or replace function public.admin_approve_seller(p_seller_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_activated boolean := false;
begin
  if auth.uid() is null or not public.is_imsiya_admin() then
    raise exception 'Only an IMSIYA administrator can approve sellers.';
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
$function$;

revoke all on function public.admin_approve_seller(uuid) from public, anon;
grant execute on function public.admin_approve_seller(uuid) to authenticated, service_role;
