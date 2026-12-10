-- A category can feed several envelopes (Dining → Dates, Shared dining…). When only one envelope
-- has the category its transactions land there automatically; when several do, they wait to be
-- sorted with those envelopes suggested. A merchant still goes to one envelope.

alter table public.finance_fund_rules drop constraint finance_fund_rules_household_id_rule_type_pattern_key;

create unique index finance_fund_rules_one_per_merchant
  on public.finance_fund_rules (household_id, pattern) where rule_type = 'merchant';
create unique index finance_fund_rules_category_envelope
  on public.finance_fund_rules (household_id, pattern, envelope_id) where rule_type = 'category';
