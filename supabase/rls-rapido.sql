-- =====================================================================================
-- v3.04 · Subida rápida de ENTREGADO / NO_ENTREGADO / ANULAR (corrige «statement timeout» al sincronizar).
-- Supabase → SQL Editor → pegar COMPLETO → Run. Se puede volver a correr. No toca datos.
--
-- Causa (medido el 11 dic): la regla «bodega: repartidor reporta» llamaba bodega_asignada_a() por CADA fila
-- ENTREGADO/NO_ENTREGADO aunque quien sube no fuera repartidor (bodega_mi_rid() nulo → «nulo AND x» igual evalúa x),
-- y bodega_asignada_a() recorría el estado de TODAS las guías de 20 días. 150 ENTREGADO = 8,4 s → pasaba el
-- límite de 8 s de Supabase y el celular no podía subir un «Cerrar liquidación».
-- Arreglo: 1) la regla solo trabaja si la cuenta es repartidor vinculado; 2) bodega_asignada_a() mira solo la guía
-- pedida (índice bodega_eventos_guia). Mismo resultado que antes: último RECIBIDO/ASIGNADO/DEVUELTO/ENTREGADO/
-- FALTANTE no anulado de los últimos 20 días es un ASIGNADO a ese repartidor.
-- Si se vuelve a correr bodega.sql, correr después usuarios.sql, pagos.sql y ESTE archivo.
-- =====================================================================================

create or replace function public.bodega_asignada_a(g text, r text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((
    select e.tipo = 'ASIGNADO' and e.d->>'rid' = r
    from public.bodega_eventos e
    where e.guia = g and e.at > now() - interval '20 days'
      and e.tipo in ('RECIBIDO','ASIGNADO','DEVUELTO','ENTREGADO','FALTANTE')
      and not exists (select 1 from public.bodega_eventos a where a.tipo = 'ANULAR' and a.d->>'ref' = e.id::text)
    order by e.at desc, e.id desc
    limit 1), false);
$$;

drop policy if exists "bodega: repartidor reporta" on public.bodega_eventos;
create policy "bodega: repartidor reporta" on public.bodega_eventos
  for insert to authenticated with check (
    coalesce(public.bodega_mi_rid() is not null, false)
    and (
      (tipo in ('ENTREGADO','NO_ENTREGADO') and d->>'rid' = public.bodega_mi_rid() and public.bodega_asignada_a(guia, d->>'rid'))
      or (tipo = 'ANULAR' and public.bodega_es_mi_reporte(d->>'ref'))
    )
  );
