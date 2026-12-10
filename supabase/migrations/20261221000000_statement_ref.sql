-- The account number from statement file names ("…-WK73XL931CAD-2026-10-01.csv"), so an upload
-- goes straight to its account even after the account is renamed here.

alter table public.finance_accounts
  add column statement_ref text check (statement_ref is null or char_length(statement_ref) between 3 and 40);

create unique index finance_accounts_statement_ref on public.finance_accounts (household_id, statement_ref) where statement_ref is not null;
