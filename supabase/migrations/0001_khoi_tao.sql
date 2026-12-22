-- Dữ liệu nằm trong lược đồ riêng "app". API công khai của Supabase không đọc được lược đồ này.
create schema if not exists app;
revoke all on schema app from public, anon, authenticated;

create table app.kv (k text primary key, v text not null);
create table app.meta (id int primary key default 1 check (id = 1), ver bigint not null default 1, daily text not null default '');
create table app.sessions (t text primary key, acc text not null, exp timestamptz not null);
create index on app.sessions (acc);
create table app.files (id text primary key, name text not null default '', type text not null, size bigint not null, by text not null, at timestamptz not null default now());
create table app.fails (k text primary key, n int not null, until timestamptz not null);
create table app.backups (day text primary key, data text not null);
insert into app.meta default values;

alter table app.kv enable row level security;
alter table app.meta enable row level security;
alter table app.sessions enable row level security;
alter table app.files enable row level security;
alter table app.fails enable row level security;
alter table app.backups enable row level security;
revoke all on all tables in schema app from public, anon, authenticated;
alter default privileges in schema app revoke all on tables from public, anon, authenticated;
alter default privileges in schema app revoke execute on functions from public, anon, authenticated;

-- Quên mật khẩu admin01: mở SQL Editor trong Supabase và chạy  select app.dat_lai_admin();
-- Lệnh trả về một mật khẩu tạm. Lần đăng nhập đầu phải đổi.
create function app.dat_lai_admin() returns text language plpgsql set search_path = '' as $$
declare
  pw text := 'Tam-' || replace(gen_random_uuid()::text, '-', '');
  salt text := replace(gen_random_uuid()::text, '-', '');
  lst jsonb;
  r jsonb;
begin
  perform 1 from app.meta where id = 1 for update;
  select v::jsonb into lst from app.kv where k = 'acc';
  lst := coalesce(lst, '[]'::jsonb);
  select e into r from jsonb_array_elements(lst) e where (e->>'root')::boolean is true limit 1;
  r := coalesce(r, '{"id":"admin01","role":"gv","root":true,"name":"Quản trị viên gốc"}'::jsonb)
    || jsonb_build_object('alg', 'tam', 'salt', salt, 'hash', encode(sha256(convert_to(salt || pw, 'UTF8')), 'hex'), 'must', true, 'off', false);
  select jsonb_build_array(r) || coalesce(jsonb_agg(e), '[]'::jsonb) into lst from jsonb_array_elements(lst) e where (e->>'root')::boolean is not true;
  insert into app.kv values ('acc', lst::text) on conflict (k) do update set v = excluded.v;
  update app.meta set ver = ver + 1;
  delete from app.sessions where acc = r->>'id';
  return pw;
end $$;
revoke all on function app.dat_lai_admin() from public, anon, authenticated;
