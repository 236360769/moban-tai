create table if not exists templates (
  id text primary key,
  code text not null,
  name text not null,
  category text not null,
  stage text not null,
  specialty text not null default '通用',
  status text not null,
  version text not null default '',
  summary text not null default '',
  usage_notes text not null default '',
  source_note text not null default '',
  sections jsonb not null default '[]'::jsonb,
  body text not null default '',
  seeded boolean not null default false,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists templates_active_idx on templates (deleted_at, category, stage, status);
create index if not exists templates_code_idx on templates (code);

create table if not exists template_revisions (
  id text primary key,
  template_id text not null references templates(id),
  snapshot jsonb not null,
  note text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists template_revisions_template_idx on template_revisions (template_id, created_at desc);
