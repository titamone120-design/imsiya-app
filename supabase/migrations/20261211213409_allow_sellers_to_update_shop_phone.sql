-- Allow shop owners to save their public contact phone number.
-- Public SELECT remains governed by the existing active-shop policy.
grant update (shop_name, description, phone) on public.shops to authenticated;
