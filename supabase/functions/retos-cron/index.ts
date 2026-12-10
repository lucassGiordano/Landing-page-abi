// retos-cron
// Se ejecuta cada hora (pg_cron) y manda:
//   1. Los tres avisos de cada reto, cuando llega la hora que cargó Abigail.
//   2. Reintentos de bienvenidas que quedaron sin enviar (el navegador se cerró
//      antes de que respondiera `retos-bienvenida`).
//
// Se despliega SIN verificación de JWT porque la llama pg_cron, que no tiene
// sesión. La autenticidad se prueba con el header `x-cron-secret`.
//
// Cada envío marca su columna *_at como candado: si el cron se ejecuta dos
// veces, el segundo no repite el mail. Si el envío falla, el candado se libera
// y se reintenta en la próxima pasada.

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

type TipoAviso = 'aviso1' | 'aviso2' | 'aviso3'

const COLUMNA: Record<TipoMail, 'bienvenida_at' | 'aviso1_at' | 'aviso2_at' | 'aviso3_at'> = {
  bienvenida: 'bienvenida_at',
  aviso1: 'aviso1_at',
  aviso2: 'aviso2_at',
  aviso3: 'aviso3_at',
}

const CAMPOS_RETO =
  'id, title, slug, description, fecha, subtitle, platform, sessions, whatsapp_url, aviso1_at, aviso2_at, aviso3_at'

// Si un aviso quedó sin enviar hace más de una semana, ya no se manda: sería
// un mail viejo sobre algo que pasó.
const VENTANA_DIAS = 7

const LOTE = 100
const MAX_LOTES = 10
const PARALELO = 5

type Fila = {
  id: string
  user_id: string
  reto_id: string
  created_at: string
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
          // Se libera el candado para que la próxima pasada reintente.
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

/**
 * Manda un aviso (1..3) a todos los anotados de los retos cuya hora ya pasó.
 * Solo a quien ya estaba anotado cuando el aviso estaba programado: el que se
 * anota tarde no recibe un aviso vencido.
 */
async function enviarAviso(admin: Admin, tipo: TipoAviso) {
  const columna = COLUMNA[tipo]
  const ahora = new Date()
  const desde = new Date(ahora.getTime() - VENTANA_DIAS * 24 * 60 * 60 * 1000).toISOString()

  const { data: retos, error } = await admin
    .from('retos')
    .select(`id, ${columna}`)
    .eq('status', 'published')
    .lte(columna, ahora.toISOString())
    .gte(columna, desde)

  if (error) {
    console.error(`No se pudieron leer los retos para ${tipo}`, error)
    return { enviados: 0, errores: 1 }
  }

  let enviados = 0
  let errores = 0

  for (const reto of retos ?? []) {
    const programado = reto[columna] as string | null
    if (!programado) continue

    for (let lote = 0; lote < MAX_LOTES; lote++) {
      const { data, error: regError } = await admin
        .from('reto_registros')
        .select(`id, user_id, reto_id, created_at, retos(${CAMPOS_RETO})`)
        .eq('reto_id', reto.id as string)
        .is(columna, null)
        .lte('created_at', programado)
        .limit(LOTE)

      if (regError) {
        console.error(`No se pudieron leer los registros (${tipo})`, regError)
        errores++
        break
      }
      if (!data?.length) break

      const r = await enviarLote(admin, data as Fila[], tipo)
      enviados += r.enviados
      errores += r.errores
      if (data.length < LOTE) break
    }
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

  const resumen = {
    aviso1: 0,
    aviso2: 0,
    aviso3: 0,
    bienvenida: 0,
    errores: 0,
  }

  for (const tipo of ['aviso1', 'aviso2', 'aviso3'] as TipoAviso[]) {
    const r = await enviarAviso(admin, tipo)
    resumen[tipo] += r.enviados
    resumen.errores += r.errores
  }

  // Bienvenidas que quedaron pendientes (falló la llamada del navegador).
  // Se esperan 15 minutos para no pisar una llamada que está en curso.
  {
    const hoy = hoyART()
    const corte = new Date(Date.now() - 15 * 60 * 1000).toISOString()
    for (let lote = 0; lote < MAX_LOTES; lote++) {
      const { data, error } = await admin
        .from('reto_registros')
        .select(`id, user_id, reto_id, created_at, retos!inner(${CAMPOS_RETO})`)
        .is('bienvenida_at', null)
        .eq('retos.status', 'published')
        .gte('retos.fecha', sumarDias(hoy, -VENTANA_DIAS))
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
