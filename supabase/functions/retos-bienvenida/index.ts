// retos-bienvenida
// La llama el navegador justo después de anotarse a un reto.
// Verifica el token del usuario, confirma que esté anotado y manda el mail de
// bienvenida una sola vez (la columna `bienvenida_at` hace de candado).
//
// Si esta llamada falla (se cerró el navegador, mala señal), la función
// `retos-cron` reintenta el envío al día siguiente.

import {
  adminClient,
  asuntoMail,
  enviarMail,
  htmlMail,
  registrarEnvio,
  textoMail,
  type RetoMail,
} from '../_shared/retos.ts'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return json({ error: 'Método no permitido' }, 405)

  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '')
  if (!token) return json({ error: 'Falta la sesión' }, 401)

  let retoId = ''
  try {
    const body = await req.json()
    retoId = String(body?.retoId ?? '').trim()
  } catch {
    return json({ error: 'Cuerpo de la petición inválido' }, 400)
  }
  if (!retoId) return json({ error: 'Falta el reto' }, 400)

  const admin = adminClient()

  // ¿Quién es? Se valida el token contra Supabase, no se confía en el body.
  const { data: authData, error: authError } = await admin.auth.getUser(token)
  const user = authData?.user
  if (authError || !user) return json({ error: 'Sesión inválida' }, 401)

  const { data: registro, error: regError } = await admin
    .from('reto_registros')
    .select('id, bienvenida_at')
    .eq('reto_id', retoId)
    .eq('user_id', user.id)
    .maybeSingle()

  if (regError) {
    console.error('No se pudo leer la anotación', regError)
    return json({ error: 'No se pudo verificar la anotación' }, 500)
  }
  if (!registro) return json({ error: 'No estás anotado en este reto' }, 404)
  if (registro.bienvenida_at) return json({ ok: true, enviado: false })

  const { data: reto, error: retoError } = await admin
    .from('retos')
    .select('id, title, slug, description, fecha, status, subtitle, platform, sessions, whatsapp_url')
    .eq('id', retoId)
    .maybeSingle()

  if (retoError || !reto) return json({ error: 'El reto no existe' }, 404)
  if (reto.status !== 'published') return json({ error: 'El reto no está publicado' }, 409)

  // Candado: solo el primero que actualiza manda el mail.
  const { data: reservado } = await admin
    .from('reto_registros')
    .update({ bienvenida_at: new Date().toISOString() })
    .eq('id', registro.id)
    .is('bienvenida_at', null)
    .select('id')

  if (!reservado?.length) return json({ ok: true, enviado: false })

  const { data: perfil } = await admin
    .from('profiles')
    .select('display_name')
    .eq('id', user.id)
    .maybeSingle()

  const destino = user.email ?? ''
  const nombre = (perfil?.display_name ?? '').trim()
  const mail = reto as RetoMail

  if (!destino) {
    await admin.from('reto_registros').update({ bienvenida_at: null }).eq('id', registro.id)
    return json({ error: 'La cuenta no tiene email' }, 400)
  }

  try {
    const providerId = await enviarMail(
      destino,
      asuntoMail('bienvenida', mail),
      htmlMail('bienvenida', mail, nombre),
      textoMail('bienvenida', mail, nombre),
    )
    await registrarEnvio(admin, {
      retoId,
      userId: user.id,
      tipo: 'bienvenida',
      email: destino,
      providerId,
    })
    return json({ ok: true, enviado: true })
  } catch (err) {
    // Si el envío falla, se libera el candado para que el cron lo reintente.
    console.error('No se pudo enviar la bienvenida', err)
    await admin.from('reto_registros').update({ bienvenida_at: null }).eq('id', registro.id)
    await registrarEnvio(admin, {
      retoId,
      userId: user.id,
      tipo: 'bienvenida',
      email: destino,
      error: String(err instanceof Error ? err.message : err),
    })
    return json({ ok: false, error: 'La anotación quedó guardada, pero el mail no salió todavía' }, 502)
  }
})
