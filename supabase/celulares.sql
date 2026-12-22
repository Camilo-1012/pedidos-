-- =====================================================================================
-- v3.17: «Celulares del equipo». Cada equipo (celular, tableta o computador) de la Bodega reporta cómo va su
-- sincronización y el ADMINISTRADOR lo ve en ☰ → Equipo: quién lo usa, versión, lecturas sin subir y error.
-- Una fila por equipo (se reemplaza en cada reporte; se borra a los 60 días sin reportar).
-- Ley 1581: NO lleva guías ni datos del cliente.
-- Seguridad: nadie lee ni escribe la tabla directamente. Cada miembro reporta con bodega_reportar_celular() y solo un
-- administrador ve la lista con bodega_celulares_estado(). La hora y la cuenta las pone el servidor.
-- Correr UNA vez en Supabase → SQL Editor → New query → pegar COMPLETO → Run (se puede volver a correr).
-- No toca bodega_eventos ni ningún dato existente.
-- =====================================================================================
create table if not exists public.bodega_celulares (
  dev       text primary key check (char_length(dev) between 1 and 20),
  user_id   uuid not null,
  usuario   text,                         -- quién entró a la app (PIN)
  equipo    text,                         -- «Celular · SM-A155M», «Computador · Windows»
  ver       text,
  pend      int  not null default 0,      -- lecturas sin subir
  rech      int  not null default 0,      -- lecturas que el servidor no aceptó
  vieja_min int,                          -- minutos que llevaba esperando la más vieja sin subir
  sinc_min  int,                          -- minutos desde su última sincronización buena (null = nunca)
  err       text,
  visto     timestamptz not null default now()
);
alter table public.bodega_celulares enable row level security;
revoke all on public.bodega_celulares from anon, authenticated;

create or replace function public.bodega_reportar_celular(p jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not coalesce(public.bodega_es_miembro(), false) then raise exception 'sin permiso' using errcode = '42501'; end if;
  insert into public.bodega_celulares as c (dev, user_id, usuario, equipo, ver, pend, rech, vieja_min, sinc_min, err, visto)
  values (left(p->>'dev', 20), auth.uid(), left(p->>'usuario', 40), left(p->>'equipo', 60), left(p->>'ver', 10),
          coalesce((p->>'pend')::int, 0), coalesce((p->>'rech')::int, 0), (p->>'vieja_min')::int, (p->>'sinc_min')::int,
          nullif(left(p->>'err', 200), ''), now())
  on conflict (dev) do update set user_id = excluded.user_id, usuario = excluded.usuario, equipo = excluded.equipo, ver = excluded.ver,
    pend = excluded.pend, rech = excluded.rech, vieja_min = excluded.vieja_min, sinc_min = excluded.sinc_min, err = excluded.err, visto = excluded.visto;
  delete from public.bodega_celulares where visto < now() - interval '60 days';
end $$;

-- Lista para el administrador: los que reportaron en los últimos 7 días, más los que subieron lecturas en los últimos
-- 3 días sin reportar (tienen una versión anterior a la 3.17: reporta = false). Las edades salen con la hora del servidor.
drop function if exists public.bodega_celulares_estado();
create function public.bodega_celulares_estado()
returns table(dev text, usuario text, cuenta text, equipo text, ver text, pend int, rech int, vieja_min int, sinc_min int, err text, hace_min int, reporta boolean)
language sql stable security definer set search_path = public as $$
  with adm as materialized (select coalesce(public.bodega_es_admin(), false) as ok)
  select c.dev, c.usuario, m.nombre, c.equipo, c.ver, c.pend, c.rech, c.vieja_min, c.sinc_min, c.err,
         floor(extract(epoch from now() - c.visto) / 60)::int, true
  from public.bodega_celulares c left join public.bodega_miembros m on m.user_id = c.user_id
  where (select ok from adm) and c.visto > now() - interval '7 days'
  union all
  select e.dev, (array_agg(e.por order by e.srv_at desc))[1], null, null, null, 0, 0, null, null, null,
         floor(extract(epoch from now() - max(e.srv_at)) / 60)::int, false
  from public.bodega_eventos e
  where (select ok from adm) and e.srv_at > now() - interval '3 days' and e.dev <> ''
    and e.dev not like 'ruta-%' and e.dev not like 'sql%'
    and not exists (select 1 from public.bodega_celulares c where c.dev = e.dev)
  group by e.dev;
$$;
revoke all on function public.bodega_reportar_celular(jsonb) from public, anon;
revoke all on function public.bodega_celulares_estado() from public, anon;
grant execute on function public.bodega_reportar_celular(jsonb) to authenticated;
grant execute on function public.bodega_celulares_estado() to authenticated;

-- Comprobación: equipos que ya reportan (0 hasta que se actualicen a la v3.17).
select count(*) as equipos, max(visto) as ultimo from public.bodega_celulares;
