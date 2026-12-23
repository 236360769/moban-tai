update templates
set status = '待核',
    confirmed_by = '',
    confirmed_at = null,
    updated_at = now()
where deleted_at is null
  and status = '现行'
  and (confirmed_by = '' or checked_source = '');
