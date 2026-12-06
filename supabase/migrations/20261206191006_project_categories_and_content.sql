alter table public.projects
  add column categories text[] not null default '{}',
  add column content_blocks jsonb,
  add constraint projects_content_blocks_array
    check (content_blocks is null or jsonb_typeof(content_blocks) = 'array');

comment on column public.projects.categories is
  'Ordered project categories. An empty array uses the legacy category column.';
comment on column public.projects.content_blocks is
  'Ordered text and image blocks. NULL uses the legacy body column.';
