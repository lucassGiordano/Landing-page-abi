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

// ---------------------------------------------------------------------------
// Sesiones y avisos (campos configurables desde el panel)
// ---------------------------------------------------------------------------

const MESES = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
]

/** Normaliza el jsonb `sessions`: fechas válidas, ordenadas por día y hora. */
export function sesionesNormalizadas(sesiones) {
  if (!Array.isArray(sesiones)) return []
  return sesiones
    .filter((s) => s && /^\d{4}-\d{2}-\d{2}$/.test(s.fecha ?? ''))
    .map((s) => ({ fecha: s.fecha, hora: s.hora ?? '', link: s.link ?? '' }))
    .sort((a, b) => `${a.fecha} ${a.hora}`.localeCompare(`${b.fecha} ${b.hora}`))
}

/**
 * "16, 17 y 18 de diciembre de 2026 · 18:00 h".
 * Si no hay sesiones cargadas cae a la fecha suelta del reto.
 */
export function resumenSesiones(sesiones, fechaSuelo = '') {
  const lista = sesionesNormalizadas(sesiones)
  const fechas = lista.length ? lista.map((s) => s.fecha) : fechaSuelo ? [fechaSuelo] : []
  if (!fechas.length) return ''

  const horas = [...new Set(lista.map((s) => s.hora).filter(Boolean))]
  const dias = fechas.map((f) => Number(f.slice(8, 10)))
  const mes = MESES[Number(fechas[0].slice(5, 7)) - 1]
  const anio = fechas[0].slice(0, 4)
  const mismoMes = new Set(fechas.map((f) => f.slice(0, 7))).size === 1

  let texto
  if (mismoMes) {
    texto =
      dias.length === 1
        ? `${dias[0]} de ${mes}`
        : `${dias.slice(0, -1).join(', ')} y ${dias[dias.length - 1]} de ${mes}`
    texto += ` de ${anio}`
  } else {
    texto = fechas.map((f) => fechaLarga(f)).join(' · ')
  }

  if (horas.length === 1) texto += ` · ${horas[0]} h`
  else if (horas.length > 1) texto += ` · ${horas.join(' y ')} h`
  return texto
}

/** Fechas de los avisos cargadas, en orden. */
export function avisosDe(reto) {
  return [reto?.aviso1_at, reto?.aviso2_at, reto?.aviso3_at].filter(Boolean).sort()
}

/** ISO → 'AAAA-MM-DDTHH:mm' en hora de Argentina, para un input datetime-local. */
export function isoADatetimeLocal(iso) {
  if (!iso) return ''
  const partes = new Intl.DateTimeFormat('en-CA', {
    timeZone: ZONA,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(iso))
  const valor = (tipo) => partes.find((p) => p.type === tipo)?.value ?? ''
  return `${valor('year')}-${valor('month')}-${valor('day')}T${valor('hour')}:${valor('minute')}`
}

/** 'AAAA-MM-DDTHH:mm' (hora de Argentina) → ISO con offset. Argentina es UTC-3 fijo. */
export function datetimeLocalAIso(valor) {
  if (!valor) return ''
  return `${valor}:00-03:00`
}

/** ISO → "sábado, 14 de diciembre, 12:00" en hora de Argentina. */
export function fechaHoraLarga(iso) {
  if (!iso) return ''
  const texto = new Intl.DateTimeFormat('es-AR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: ZONA,
    hourCycle: 'h23',
  }).format(new Date(iso))
  return texto.replace(/,(\s\d{2}:\d{2})$/, ',$1')
}
