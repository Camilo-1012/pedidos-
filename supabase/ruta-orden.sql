-- v3.14: orden de la ruta compartido entre los equipos de una misma persona (computador ↔ celular).
-- Una fila por persona: el orden de las paradas pendientes y sus números, tal como los dejó el último equipo que ordenó.
-- Solo ids y números (sin datos del cliente). Se puede correr más de una vez. No toca las tablas existentes.
-- Correr en Supabase → SQL Editor. Requiere equipo.sql (usa public.es_miembro()).

create table if not exists public.ruta_orden (
  owner      uuid primary key references auth.users(id) on delete cascade,
  data       jsonb not null,
  updated_at timestamptz not null default now()
);

-- La hora la pone el servidor (decide cuál orden es el último aunque los relojes de los equipos no coincidan).
create or replace function public.ruta_orden_tocar() returns trigger
language plpgsql set search_path = public as $$
begin
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists ruta_orden_tocar on public.ruta_orden;
create trigger ruta_orden_tocar before insert or update on public.ruta_orden
  for each row execute function public.ruta_orden_tocar();

-- Cada persona solo ve y cambia su propia fila (ni el administrador ve la de otros).
alter table public.ruta_orden enable row level security;

drop policy if exists "ver mi orden" on public.ruta_orden;
create policy "ver mi orden" on public.ruta_orden
  for select to authenticated using (public.es_miembro() and owner = auth.uid());

drop policy if exists "crear mi orden" on public.ruta_orden;
create policy "crear mi orden" on public.ruta_orden
  for insert to authenticated with check (public.es_miembro() and owner = auth.uid());

drop policy if exists "cambiar mi orden" on public.ruta_orden;
create policy "cambiar mi orden" on public.ruta_orden
  for update to authenticated
  using      (public.es_miembro() and owner = auth.uid())
  with check (public.es_miembro() and owner = auth.uid());

revoke all on public.ruta_orden from anon;
grant select, insert, update on public.ruta_orden to authenticated;
