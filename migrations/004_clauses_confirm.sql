alter table templates add column if not exists checked_source text not null default '';
alter table templates add column if not exists confirmed_by text not null default '';
alter table templates add column if not exists confirmed_at timestamptz;

create table if not exists clauses (
  id text primary key,
  code text not null,
  title text not null,
  body text not null,
  specialty text not null default '通用',
  mandatory boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists template_clauses (
  template_id text not null references templates(id),
  clause_id text not null references clauses(id),
  inserted_text text not null,
  clause_updated_at timestamptz not null,
  primary key (template_id, clause_id)
);
