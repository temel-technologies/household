-- The statement row exactly as it was in the uploaded CSV, for the raw transaction view.
-- Rows imported before this migration have none.
alter table public.finance_transactions add column raw_line text;
