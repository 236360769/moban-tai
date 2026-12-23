alter table templates add column if not exists sync_path text not null default '';

create table if not exists sync_settings (
  id text primary key,
  github_owner text not null,
  github_repo text not null,
  github_branch text not null,
  knowledge_path text not null,
  updated_at timestamptz not null default now()
);

insert into sync_settings (id, github_owner, github_repo, github_branch, knowledge_path)
values ('default', '236360769', 'agent-skills', 'main', 'knowledge-base/90-模板库/模板台同步')
on conflict (id) do nothing;

create table if not exists sync_events (
  id text primary key,
  template_id text,
  action text not null,
  status text not null,
  message text not null,
  created_at timestamptz not null default now()
);

create index if not exists sync_events_created_idx on sync_events (created_at desc);
