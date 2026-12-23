create table if not exists fill_records (
  id text primary key,
  template_id text not null references templates(id),
  template_code text not null,
  template_name text not null,
  template_version text not null default '',
  template_status text not null,
  filled_by text not null,
  format text not null,
  created_at timestamptz not null default now()
);

create index if not exists fill_records_template_idx on fill_records (template_id, created_at desc);

update templates as older
set status = '历史',
    confirmed_by = '',
    confirmed_at = null,
    updated_at = now()
where older.deleted_at is null
  and older.status = '现行'
  and exists (
    select 1
    from templates as newer
    where newer.deleted_at is null
      and newer.status = '现行'
      and newer.code = older.code
      and (
        newer.updated_at > older.updated_at
        or (newer.updated_at = older.updated_at and newer.id > older.id)
      )
  );
