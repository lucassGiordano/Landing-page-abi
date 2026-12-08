// Utilidades compartidas por las funciones de retos.
//
// - Cliente con service_role (puede leer/escribir sin RLS).
// - Formatos de fecha en horario de Argentina.
// - Plantillas de los tres correos, con el mismo diseño que los mails de cuenta.
// - Envío por Resend (https://resend.com).

import { createClient } from 'npm:@supabase/supabase-js@2'

export const ZONA = 'America/Argentina/Buenos_Aires'

export function adminClient() {
  const url = Deno.env.get('SUPABASE_URL')
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (!url || !key) throw new Error('Faltan SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY')
  return createClient(url, key, { auth: { persistSession: false } })
}

export function baseUrl() {
  return (Deno.env.get('APP_BASE_URL') ?? 'https://abigailvajdacuerporaiz.com.ar').replace(/\/+$/, '')
}

/** Fecha de hoy en Argentina, como 'AAAA-MM-DD'. */
export function hoyART(): string {
  const partes = new Intl.DateTimeFormat('en-CA', {
    timeZone: ZONA,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date())
  const valor = (tipo: string) => partes.find((p) => p.type === tipo)?.value ?? ''
  return `${valor('year')}-${valor('month')}-${valor('day')}`
}

/** 'AAAA-MM-DD' + n días → 'AAAA-MM-DD'. */
export function sumarDias(fecha: string, dias: number): string {
  const [y, m, d] = fecha.split('-').map(Number)
  const base = new Date(Date.UTC(y, m - 1, d + dias, 12))
  return base.toISOString().slice(0, 10)
}

/** '2027-03-15' → '15 de marzo de 2027'. */
export function fechaLarga(fecha: string): string {
  const [y, m, d] = fecha.split('-').map(Number)
  return new Intl.DateTimeFormat('es-AR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(y, m - 1, d, 12)))
}

export type TipoMail = 'bienvenida' | 'recordatorio7' | 'recordatorio_dia'

export type RetoMail = {
  title: string
  slug: string
  description: string
  fecha: string
}

function esc(texto: string): string {
  return texto
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

export function asuntoMail(tipo: TipoMail, reto: RetoMail): string {
  if (tipo === 'bienvenida') return `Ya estás anotado en ${reto.title}`
  if (tipo === 'recordatorio7') return `Falta una semana para ${reto.title}`
  return `Hoy es ${reto.title}`
}

// `previo` se arma acá con el texto ya escapado: es HTML propio, no input del usuario.
function cuerpoMail(tipo: TipoMail, reto: RetoMail): {
  titulo: string
  previo: string
  cierre: string
  boton: string
} {
  const cuando = esc(fechaLarga(reto.fecha))
  const tituloReto = `<strong>${esc(reto.title)}</strong>`

  if (tipo === 'bienvenida') {
    return {
      titulo: 'Te anotaste',
      previo: `<p style="margin:0 0 14px;">Quedaste anotado en ${tituloReto}, el ${cuando}. Te vamos a escribir dos veces más: una semana antes y el mismo día, para que no se te pase.</p>`,
      cierre: 'Si no querés participar, podés cancelar tu anotación desde la página del reto.',
      boton: 'Ver el reto',
    }
  }

  if (tipo === 'recordatorio7') {
    return {
      titulo: 'Falta una semana',
      previo: `<p style="margin:0 0 14px;">El ${cuando} es ${tituloReto}. Falta una semana: andá reservando el momento y contale a quien quieras invitarlo.</p>`,
      cierre: 'Te vuelvo a escribir el mismo día con el recordatorio final.',
      boton: 'Ver los detalles',
    }
  }

  return {
    titulo: 'Es hoy',
    previo: `<p style="margin:0 0 14px;">${tituloReto} es hoy, ${cuando}. Este es el último recordatorio: nos vemos.</p>`,
    cierre: 'Si no podés participar, cancelá tu anotación desde la página del reto.',
    boton: 'Abrir el reto',
  }
}

export function htmlMail(tipo: TipoMail, reto: RetoMail, nombre: string): string {
  const url = `${baseUrl()}/cursos/retos/${reto.slug}`
  const { titulo, previo, cierre, boton } = cuerpoMail(tipo, reto)
  const saludo = nombre ? `Hola, ${esc(nombre)}:` : 'Hola:'

  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#f2ece0;padding:32px 12px;">
<tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background-color:#f8f4ea;border-top:4px solid #6c7a56;">

  <tr><td style="padding:32px 36px 0 36px;">
    <p style="margin:0;font-family:'Work Sans',Helvetica,Arial,sans-serif;font-size:11px;letter-spacing:0.22em;text-transform:uppercase;color:#b3603f;">
      Cuerpo Raíz · Retos
    </p>
  </td></tr>

  <tr><td style="padding:14px 36px 0 36px;">
    <h1 style="margin:0;font-family:'Fraunces',Georgia,'Times New Roman',serif;font-weight:400;font-size:26px;line-height:1.25;color:#2c3524;">
      ${esc(titulo)}
    </h1>
  </td></tr>

  <tr><td style="padding:18px 36px 0 36px;font-family:'Work Sans',Helvetica,Arial,sans-serif;font-size:15px;line-height:1.7;color:#4a5240;">
    <p style="margin:0 0 14px;">${saludo}</p>
    ${previo}
  </td></tr>

  <tr><td style="padding:10px 36px 0 36px;">
    <table role="presentation" cellpadding="0" cellspacing="0"><tr>
      <td style="background-color:#b3603f;">
        <a href="${url}" style="display:inline-block;padding:14px 28px;font-family:'Work Sans',Helvetica,Arial,sans-serif;font-size:13px;font-weight:600;letter-spacing:0.12em;text-transform:uppercase;color:#f8f4ea;text-decoration:none;">
          ${boton}
        </a>
      </td>
    </tr></table>
  </td></tr>

  <tr><td style="padding:22px 36px 0 36px;font-family:'Work Sans',Helvetica,Arial,sans-serif;font-size:13px;line-height:1.6;color:#4a5240;">
    <p style="margin:0;">${cierre}</p>
    <p style="margin:12px 0 0;font-size:12px;color:#6c7a56;">Fecha: ${esc(cuando)}</p>
  </td></tr>

  <tr><td style="padding:28px 36px 32px 36px;">
    <hr style="border:0;border-top:1px solid #ded5c2;margin:0 0 16px;">
    <p style="margin:0;font-family:'Work Sans',Helvetica,Arial,sans-serif;font-size:12px;line-height:1.6;color:#6c7a56;">
      Cuerpo Raíz · Abigail Vajda<br>
      <a href="https://abigailvajdacuerporaiz.com.ar" style="color:#6c7a56;text-decoration:none;">abigailvajdacuerporaiz.com.ar</a>
    </p>
  </td></tr>

</table>
</td></tr>
</table>`
}

export function textoMail(tipo: TipoMail, reto: RetoMail, nombre: string): string {
  const cuando = fechaLarga(reto.fecha)
  const saludo = nombre ? `Hola, ${nombre}:` : 'Hola:'
  const url = `${baseUrl()}/cursos/retos/${reto.slug}`
  const cuerpo =
    tipo === 'bienvenida'
      ? `Quedaste anotado en ${reto.title}, el ${cuando}. Te vamos a escribir una semana antes y el mismo día.`
      : tipo === 'recordatorio7'
        ? `El ${cuando} es ${reto.title}. Falta una semana.`
        : `${reto.title} es hoy, ${cuando}. Este es el último recordatorio.`

  return `${saludo}

${cuerpo}

${reto.description || ''}

Ver el reto: ${url}

Cuerpo Raíz · Abigail Vajda
`
}

/** Envía un mail con Resend. Devuelve el id del proveedor. */
export async function enviarMail(destino: string, asunto: string, html: string, texto: string): Promise<string> {
  const apiKey = Deno.env.get('RESEND_API_KEY')
  const remitente = Deno.env.get('RETOS_FROM_EMAIL') ?? 'Cuerpo Raíz <retos@abigailvajdacuerporaiz.com.ar>'
  if (!apiKey) throw new Error('Falta RESEND_API_KEY')

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: remitente,
      to: [destino],
      subject: asunto,
      html,
      text: texto,
    }),
  })

  const data = await res.json().catch(() => null)
  if (!res.ok || !data?.id) {
    throw new Error(`Resend ${res.status}: ${data?.message ?? 'sin detalle'}`)
  }
  return String(data.id)
}

/** Registra el intento en la bitácora. Nunca corta el flujo por un error acá. */
export async function registrarEnvio(
  admin: ReturnType<typeof adminClient>,
  datos: { retoId: string; userId: string | null; tipo: TipoMail; email: string; providerId?: string; error?: string },
): Promise<void> {
  const { error } = await admin.from('reto_emails').insert({
    reto_id: datos.retoId,
    user_id: datos.userId,
    tipo: datos.tipo,
    email: datos.email,
    provider_id: datos.providerId ?? null,
    error: datos.error ?? null,
  })
  if (error) console.error('No se pudo registrar el envío', error)
}
