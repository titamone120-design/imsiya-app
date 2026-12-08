drop function if exists public.finalize_paypal_paid_order(uuid, text, text);
drop function if exists public.process_paypal_shop_event(text, text, text);
drop table if exists public.paypal_webhook_events;
drop table if exists public.paypal_billing_config;
-- Keep legacy PayPal reference columns on orders, shop_subscriptions and payout_requests.
-- They contain historical subscription identifiers and are retained to protect transaction history.