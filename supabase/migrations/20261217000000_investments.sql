-- Investment accounts (TFSA, RRSP, FHSA, non-registered…). Money moved in is a contribution and
-- money moved out a withdrawal (both kind 'transfer'); buying and selling inside the account is
-- kind 'trade', which is neither spending nor a transfer.

alter table public.finance_accounts drop constraint finance_accounts_kind_check;
alter table public.finance_accounts
  add constraint finance_accounts_kind_check check (kind in ('chequing', 'savings', 'credit_card', 'investment', 'other'));

alter table public.finance_transactions drop constraint finance_transactions_kind_check;
alter table public.finance_transactions
  add constraint finance_transactions_kind_check check (kind in ('spend', 'income', 'transfer', 'refund', 'fee', 'trade'));
