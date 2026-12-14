-- Tasks done together: everyone in completed_with shares the credit with completed_by,
-- and the effort points are split evenly between them.
alter table public.task_occurrences
  add column completed_with uuid[] not null default '{}';
