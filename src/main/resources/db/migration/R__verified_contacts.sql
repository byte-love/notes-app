alter table app_user add column if not exists verified_email varchar(254) unique;
alter table app_user add column if not exists verified_phone varchar(16) unique;
