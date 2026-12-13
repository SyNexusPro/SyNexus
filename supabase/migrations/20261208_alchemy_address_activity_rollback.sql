-- ROLLBACK for 20261208_alchemy_address_activity.sql
-- Apply ONLY if you must undo the Alchemy Address Activity tables.
-- Prefer restore from backup when possible.

drop table if exists public.alchemy_watchlist_addresses;
drop table if exists public.alchemy_webhook_events;
