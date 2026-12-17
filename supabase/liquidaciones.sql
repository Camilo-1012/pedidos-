-- =====================================================================================
-- v3.07: «Mis pagos» del repartidor. La bodega publica la liquidación de cada repartidor por quincena (la misma que
-- ve quien paga) y el repartidor la consulta en su app de Ruta. Una fila por repartidor y quincena (se reemplaza en
-- cada publicación: al cerrar su liquidación, al marcar o deshacer un pago, o con «Publicar al repartidor»).
-- Ley 1581: NO lleva datos del cliente (solo guía, día, salida, zona, empresa, resultado y valor).
-- Seguridad: la bodega (miembros activos) escribe y lee; el repartidor NO lee la tabla: solo su propia fila con
-- bodega_mi_liquidacion() (por el vínculo cuenta ↔ repartidor de bodega_vinculos).
-- Correr UNA vez en Supabase → SQL Editor → New query → pegar COMPLETO → Run (se puede volver a correr).
-- No toca bodega_eventos ni ningún dato existente.
-- =====================================================================================
create table if not exists public.bodega_liquidaciones (
  rid    text not null check (char_length(rid) between 1 and 60),
  q      text not null check (q ~ '^\d{4}-\d{2}-[12]$'),
  datos  jsonb not null check (pg_column_size(datos) < 600000),
  at     timestamptz not null default now(),
  por    text check (char_length(por) <= 80),
  user_id uuid default auth.uid(),
  primary key (rid, q)
);
alter table public.bodega_liquidaciones enable row level security;

drop policy if exists "bodega: ver liquidaciones" on public.bodega_liquidaciones;
create policy "bodega: ver liquidaciones" on public.bodega_liquidaciones for select to authenticated using (public.bodega_es_miembro());
drop policy if exists "bodega: publicar liquidaciones" on public.bodega_liquidaciones;
create policy "bodega: publicar liquidaciones" on public.bodega_liquidaciones for insert to authenticated with check (public.bodega_es_miembro());
drop policy if exists "bodega: actualizar liquidaciones" on public.bodega_liquidaciones;
create policy "bodega: actualizar liquidaciones" on public.bodega_liquidaciones for update to authenticated using (public.bodega_es_miembro()) with check (public.bodega_es_miembro());
revoke all on public.bodega_liquidaciones from anon;
grant select, insert, update on public.bodega_liquidaciones to authenticated;

-- El repartidor: solo SUS liquidaciones (las 6 quincenas más recientes). Sin vínculo no devuelve nada.
drop function if exists public.bodega_mi_liquidacion();
create function public.bodega_mi_liquidacion()
returns table(q text, datos jsonb, at timestamptz)
language sql stable security definer set search_path = public as $$
  select l.q, l.datos, l.at from public.bodega_liquidaciones l
  where l.rid = public.bodega_mi_rid()
  order by l.q desc limit 6;
$$;
revoke all on function public.bodega_mi_liquidacion() from public, anon;
grant execute on function public.bodega_mi_liquidacion() to authenticated;

-- Comprobación: cuántas liquidaciones hay publicadas y la última.
select count(*) as liquidaciones, max(at) as ultima from public.bodega_liquidaciones;
