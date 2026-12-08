// retos-cron
// Se ejecuta una vez por día (pg_cron, 10:00 de Argentina) y manda:
//   1. Los recordatorios de "falta una semana" (retos que caen dentro de 7 días).
//   2. Los recordatorios del "es hoy" (retos que caen hoy).
//   3. Reintentos de bienvenidas que quedaron sin enviar (el navegador se cerró
//      antes de que respondiera `retos-bienvenida`).
//
// Se despliega SIN verificación de JWT porque la llama pg_cron, que no tiene
// sesión. La autenticidad se prueba con el header `x-cron-secret`.
//
// Cada envío marca su columna *_at como candado: si el cron se ejecuta dos
// veces, el segundo no repite el mail.

import {
  adminClient,
  asuntoMail,
  enviarMail,
  hoyART,
  htmlMail,
  registrarEnvio,
  sumarDias,
  textoMail,
  type RetoMail,
  type TipoMail,
} from '../_shared/retos.ts'

const COLUMNA: Record<TipoMail, 'bienvenida_at' | 'recordatorio7_at' | 'recordatorio_dia_at'> = {
  bienvenida: 'bienvenida_at',
  recordatorio7: 'recordatorio7_at',
  recordatorio_dia: 'recordatorio_dia_at',
}

const LOTE = 100
const MAX_LOTES = 10
const PARALELO = 5

type Fila = {
  id: string
  user_id: string
  reto_id: string
  retos: RetoMail | RetoMail[] | null
}

type Admin = ReturnType<typeof adminClient>

function retoDe(fila: Fila): RetoMail | null {
  const valor = Array.isArray(fila.retos) ? fila.retos[0] : fila.retos
  if (!valor) return null
  return valor
}

async function perfiles(admin: Admin, ids: string[]) {
  if (!ids.length) return new Map<string, { email: string; nombre: string }>()
  const { data } = await admin.from('profiles').select('id, email, display_name').in('id', ids)
  return new Map(
    (data ?? []).map((p) => [p.id as string, { email: (p.email ?? '') as string, nombre: (p.display_name ?? '') as string }]),
  )
}

/** Reclama las filas y manda los mails. Devuelve { enviados, errores }. */
async function enviarLote(admin: Admin, filas: Fila[], tipo: TipoMail) {
  const columna = COLUMNA[tipo]
  const ids = filas.map((f) => f.id)
  if (!ids.length) return { enviados: 0, errores: 0 }

  const { data: reclamadas, error } = await admin
    .from('reto_registros')
    .update({ [columna]: new Date().toISOString() })
    .in('id', ids)
    .is(columna, null)
    .select('id')

  if (error) {
    console.error(`No se pudieron reclamar los envíos de ${tipo}`, error)
    return { enviados: 0, errores: filas.length }
  }

  const tomadas = new Set((reclamadas ?? []).map((r) => r.id as string))
  const aEnviar = filas.filter((f) => tomadas.has(f.id) && retoDe(f))
  if (!aEnviar.length) return { enviados: 0, errores: 0 }

  const gente = await perfiles(admin, [...new Set(aEnviar.map((f) => f.user_id))])
  let enviados = 0
  let errores = 0

  for (let i = 0; i < aEnviar.length; i += PARALELO) {
    const tanda = aEnviar.slice(i, i + PARALELO)
    await Promise.allSettled(
      tanda.map(async (fila) => {
        const reto = retoDe(fila) as RetoMail
        const persona = gente.get(fila.user_id)
        const destino = persona?.email ?? ''

        if (!destino) {
          errores++
          await admin.from('reto_registros').update({ [columna]: null }).eq('id', fila.id)
          await registrarEnvio(admin, {
            retoId: fila.reto_id,
            userId: fila.user_id,
            tipo,
            email: '',
            error: 'sin_email',
          })
          return
        }

        try {
          const providerId = await enviarMail(
            destino,
            asuntoMail(tipo, reto),
            htmlMail(tipo, reto, persona?.nombre ?? ''),
            textoMail(tipo, reto, persona?.nombre ?? ''),
          )
          enviados++
          await registrarEnvio(admin, {
            retoId: fila.reto_id,
            userId: fila.user_id,
            tipo,
            email: destino,
            providerId,
          })
        } catch (err) {
          errores++
          console.error(`No se pudo enviar ${tipo}`, err)
          // Se libera el candado para que el próximo día reintente.
          await admin.from('reto_registros').update({ [columna]: null }).eq('id', fila.id)
          await registrarEnvio(admin, {
            retoId: fila.reto_id,
            userId: fila.user_id,
            tipo,
            email: destino,
            error: String(err instanceof Error ? err.message : err),
          })
        }
      }),
    )
  }

  return { enviados, errores }
}

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST' && req.method !== 'GET') {
    return new Response('Método no permitido', { status: 405 })
  }

  const secreto = Deno.env.get('RETOS_CRON_SECRET') ?? ''
  if (!secreto) {
    console.error('Falta RETOS_CRON_SECRET en la configuración de la función')
    return new Response('Función sin configurar', { status: 500 })
  }
  if (req.headers.get('x-cron-secret') !== secreto) {
    return new Response('No autorizado', { status: 401 })
  }

  const admin = adminClient()
  const hoy = hoyART()
  const en7 = sumarDias(hoy, 7)
  const resumen = { hoy, en7, bienvenida: 0, recordatorio7: 0, recordatorio_dia: 0, errores: 0 }

  // Retos publicados que caen hoy y dentro de siete días.
  const { data: retos, error: retosError } = await admin
    .from('retos')
    .select('id, title, slug, description, fecha')
    .eq('status', 'published')
    .in('fecha', [hoy, en7])

  if (retosError) {
    console.error('No se pudieron leer los retos', retosError)
    return new Response(JSON.stringify({ ok: false, error: 'retos' }), { status: 500 })
  }

  const retosHoy = (retos ?? []).filter((r) => r.fecha === hoy)
  const retosEn7 = (retos ?? []).filter((r) => r.fecha === en7)

  // 1. Recordatorio de una semana. Se omite a quien se anotó en las últimas
  //    24 h: ya recibió la bienvenida y dos mails el mismo día sobran.
  if (retosEn7.length) {
    const corte = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()
    for (let lote = 0; lote < MAX_LOTES; lote++) {
      const { data, error } = await admin
        .from('reto_registros')
        .select('id, user_id, reto_id, retos(id, title, slug, description, fecha)')
        .in('reto_id', retosEn7.map((r) => r.id))
        .is('recordatorio7_at', null)
        .lte('created_at', corte)
        .limit(LOTE)

      if (error) {
        console.error('No se pudieron leer los registros (7 días)', error)
        resumen.errores++
        break
      }
      if (!data?.length) break

      const r = await enviarLote(admin, data as Fila[], 'recordatorio7')
      resumen.recordatorio7 += r.enviados
      resumen.errores += r.errores
      if (data.length < LOTE) break
    }
  }

  // 2. Recordatorio del día.
  if (retosHoy.length) {
    for (let lote = 0; lote < MAX_LOTES; lote++) {
      const { data, error } = await admin
        .from('reto_registros')
        .select('id, user_id, reto_id, retos(id, title, slug, description, fecha)')
        .in('reto_id', retosHoy.map((r) => r.id))
        .is('recordatorio_dia_at', null)
        .limit(LOTE)

      if (error) {
        console.error('No se pudieron leer los registros (día)', error)
        resumen.errores++
        break
      }
      if (!data?.length) break

      const r = await enviarLote(admin, data as Fila[], 'recordatorio_dia')
      resumen.recordatorio_dia += r.enviados
      resumen.errores += r.errores
      if (data.length < LOTE) break
    }
  }

  // 3. Bienvenidas que quedaron pendientes (falló la llamada del navegador).
  //    Se esperan 15 minutos para no pisar una llamada que está en curso.
  {
    const corte = new Date(Date.now() - 15 * 60 * 1000).toISOString()
    for (let lote = 0; lote < MAX_LOTES; lote++) {
      const { data, error } = await admin
        .from('reto_registros')
        .select('id, user_id, reto_id, retos!inner(id, title, slug, description, fecha)')
        .is('bienvenida_at', null)
        .eq('retos.status', 'published')
        .gte('retos.fecha', hoy)
        .lte('created_at', corte)
        .gte('created_at', new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString())
        .limit(LOTE)

      if (error) {
        console.error('No se pudieron leer las bienvenidas pendientes', error)
        resumen.errores++
        break
      }
      if (!data?.length) break

      const r = await enviarLote(admin, data as Fila[], 'bienvenida')
      resumen.bienvenida += r.enviados
      resumen.errores += r.errores
      if (data.length < LOTE) break
    }
  }

  console.log('Resumen de retos-cron', resumen)
  return new Response(JSON.stringify({ ok: true, ...resumen }), {
    headers: { 'Content-Type': 'application/json' },
  })
})
