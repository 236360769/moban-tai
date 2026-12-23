create table if not exists body_images (
  id text primary key,
  mime text not null,
  data text not null,
  created_at timestamptz not null default now()
);
