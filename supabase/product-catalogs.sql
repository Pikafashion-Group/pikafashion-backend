-- Crea un bucket privado para PDF y una tabla de metadatos de catálogos en Supabase.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('product-catalogs', 'product-catalogs', false, 52428800, array['application/pdf'])
on conflict (id) do update set public = false, file_size_limit = 52428800, allowed_mime_types = array['application/pdf'];

create table if not exists public.product_catalogs (
  id uuid primary key,
  name text not null check (char_length(name) between 1 and 120),
  category text not null check (char_length(category) between 1 and 80),
  file_path text not null unique,
  uploaded_at timestamptz not null default now()
);

alter table public.product_catalogs enable row level security;
grant select, insert, update, delete on public.product_catalogs to anon;
drop policy if exists "catalogs anon access" on public.product_catalogs;
create policy "catalogs anon access" on public.product_catalogs for all to anon using (true) with check (true);

drop policy if exists "catalog pdf anon access" on storage.objects;
create policy "catalog pdf anon access" on storage.objects for all to anon
  using (bucket_id = 'product-catalogs') with check (bucket_id = 'product-catalogs');
