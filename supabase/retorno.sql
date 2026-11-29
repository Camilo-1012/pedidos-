-- =====================================================================================
-- v2.63: devolución al proveedor (RETORNO). La bodega le entrega a su proveedor los paquetes devueltos.
-- Correr UNA vez en Supabase → SQL Editor → New query → pegar COMPLETO → Run (se puede volver a correr).
-- No toca datos: solo agrega el tipo RETORNO a la lista de tipos permitidos.
-- =====================================================================================
alter table public.bodega_eventos drop constraint if exists bodega_eventos_tipo_ok;
alter table public.bodega_eventos add constraint bodega_eventos_tipo_ok check (tipo in
  ('REP','REP_ZONAS','ZONA','LOTE','LOTE_CERRADO','ESPERADO','RECIBIDO','NOVEDAD','UBICACION','ASIGNADO','DEVUELTO','ENTREGADO','NO_ENTREGADO','FALTANTE','ANULAR','PAGO','TARIFA','RETORNO'));
alter table public.bodega_eventos drop constraint if exists bodega_eventos_guia_ok;
alter table public.bodega_eventos add constraint bodega_eventos_guia_ok check ((tipo in ('REP','REP_ZONAS','ZONA','LOTE','LOTE_CERRADO','PAGO','TARIFA')) = (guia is null));
