// Fechas de los retos. Se guardan como 'AAAA-MM-DD' (sin hora) y se comparan
// siempre en horario de Argentina: si el servidor está en UTC, "hoy" a las 22
// todavía es hoy acá.
const ZONA = 'America/Argentina/Buenos_Aires'

export function hoyART() {
  const partes = new Intl.DateTimeFormat('en-CA', {
    timeZone: ZONA,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date())
  const valor = (tipo) => partes.find((p) => p.type === tipo)?.value ?? ''
  return `${valor('year')}-${valor('month')}-${valor('day')}`
}

/** Días que faltan para la fecha (negativo si ya pasó). */
export function diasPara(fecha) {
  if (!fecha) return 0
  const [y, m, d] = fecha.split('-').map(Number)
  const [hy, hm, hd] = hoyART().split('-').map(Number)
  return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(hy, hm - 1, hd)) / 86400000)
}

/** '2027-03-15' → '15 de marzo de 2027'. */
export function fechaLarga(fecha) {
  if (!fecha) return ''
  const [y, m, d] = fecha.split('-').map(Number)
  return new Intl.DateTimeFormat('es-AR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(y, m - 1, d, 12)))
}

/** Texto corto para la tarjeta: "Hoy", "Faltan 12 días", "Terminó". */
export function cuandoEs(fecha) {
  const dias = diasPara(fecha)
  if (dias === 0) return 'Es hoy'
  if (dias === 1) return 'Es mañana'
  if (dias > 1) return `Faltan ${dias} días`
  if (dias === -1) return 'Fue ayer'
  return 'Ya pasó'
}

export function fechaParaInput(valor) {
  if (!valor) return ''
  return valor.slice(0, 10)
}

/** '2027-03-15' - 7 → '2027-03-08'. Sirve para mostrar la fecha del recordatorio. */
export function sumarDias(fecha, dias) {
  if (!fecha) return ''
  const [y, m, d] = fecha.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d + dias, 12)).toISOString().slice(0, 10)
}
