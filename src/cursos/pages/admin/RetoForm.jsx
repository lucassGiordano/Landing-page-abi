import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { supabase } from '../../lib/supabase.js'
import { useAuth } from '../../context/AuthContext.jsx'
import { slugify } from '../../lib/format.js'
import {
  datetimeLocalAIso,
  fechaHoraLarga,
  fechaParaInput,
  isoADatetimeLocal,
  resumenSesiones,
  sesionesNormalizadas,
} from '../../lib/retos.js'

const SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/

const VACIO = {
  title: '',
  slug: '',
  subtitle: '',
  description: '',
  image_url: '',
  platform: '',
  duration_min: '',
  capacity: '',
  replay: '',
  whatsapp_url: '',
  thanks_title: '',
  thanks_text: '',
  status: 'draft',
  aviso1: '',
  aviso2: '',
  aviso3: '',
}

const campo = { display: 'block', width: '100%' }
const grupo = { display: 'grid', gap: 14, border: '1px solid #ddd', padding: 16 }
const ayuda = { margin: 0, fontSize: '0.82rem', color: '#666' }

export default function RetoForm() {
  const { id } = useParams()
  const esNuevo = !id
  const navigate = useNavigate()
  const { user } = useAuth()

  const [campos, setCampos] = useState(VACIO)
  const [sesiones, setSesiones] = useState([{ fecha: '', hora: '18:00', link: '' }])
  const [slugManual, setSlugManual] = useState(false)
  const [cargando, setCargando] = useState(!esNuevo)
  const [error, setError] = useState('')
  const [aviso, setAviso] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (esNuevo) return
    supabase
      .from('retos')
      .select('*')
      .eq('id', id)
      .single()
      .then(({ data, error }) => {
        if (error || !data) {
          setError('No se encontró el reto.')
        } else {
          setCampos({
            title: data.title ?? '',
            slug: data.slug ?? '',
            subtitle: data.subtitle ?? '',
            description: data.description ?? '',
            image_url: data.image_url ?? '',
            platform: data.platform ?? '',
            duration_min: data.duration_min ? String(data.duration_min) : '',
            capacity: data.capacity ? String(data.capacity) : '',
            replay: data.replay ?? '',
            whatsapp_url: data.whatsapp_url ?? '',
            thanks_title: data.thanks_title ?? '',
            thanks_text: data.thanks_text ?? '',
            status: data.status ?? 'draft',
            aviso1: isoADatetimeLocal(data.aviso1_at),
            aviso2: isoADatetimeLocal(data.aviso2_at),
            aviso3: isoADatetimeLocal(data.aviso3_at),
          })
          setSlugManual(true)
          const cargadas = sesionesNormalizadas(data.sessions)
          setSesiones(
            cargadas.length
              ? cargadas
              : [{ fecha: fechaParaInput(data.fecha), hora: '18:00', link: '' }],
          )
        }
        setCargando(false)
      })
  }, [id, esNuevo])

  function set(nombre, valor) {
    setCampos((prev) => ({ ...prev, [nombre]: valor }))
  }

  function onTitleChange(valor) {
    setCampos((prev) => ({
      ...prev,
      title: valor,
      slug: prev.slug && slugManual ? prev.slug : slugify(valor),
    }))
  }

  function setSesion(indice, nombre, valor) {
    setSesiones((prev) =>
      prev.map((s, i) => (i === indice ? { ...s, [nombre]: valor } : s)),
    )
  }

  function agregarSesion() {
    const ultima = sesiones[sesiones.length - 1]
    setSesiones([
      ...sesiones,
      { fecha: ultima?.fecha ?? '', hora: ultima?.hora || '18:00', link: '' },
    ])
  }

  function quitarSesion(indice) {
    if (sesiones.length === 1) return
    setSesiones((prev) => prev.filter((_, i) => i !== indice))
  }

  async function guardar(e) {
    e.preventDefault()
    setError('')
    setAviso('')

    const t = campos.title.trim()
    const s = campos.slug.trim()
    if (!t) return setError('El título es obligatorio.')
    if (!SLUG_RE.test(s))
      return setError('El slug solo admite minúsculas, números y guiones (ej: reto-de-primavera).')

    const ordenadas = sesionesNormalizadas(sesiones)
    if (!ordenadas.length) return setError('Cargá al menos un día del reto (fecha).')

    const avisos = [campos.aviso1, campos.aviso2, campos.aviso3]
      .filter(Boolean)
      .map(datetimeLocalAIso)
    if (avisos.join() !== [...avisos].sort().join())
      return setError('Los avisos tienen que ir en orden: el 1 antes del 2, y el 2 antes del 3.')

    const payload = {
      title: t,
      slug: s,
      subtitle: campos.subtitle.trim(),
      description: campos.description.trim(),
      image_url: campos.image_url.trim(),
      platform: campos.platform.trim(),
      duration_min: campos.duration_min ? Number(campos.duration_min) : null,
      capacity: campos.capacity ? Number(campos.capacity) : null,
      replay: campos.replay.trim(),
      whatsapp_url: campos.whatsapp_url.trim(),
      thanks_title: campos.thanks_title.trim(),
      thanks_text: campos.thanks_text.trim(),
      sessions: ordenadas,
      // La primera sesión manda para ordenar la lista y para saber si ya pasó.
      fecha: ordenadas[0].fecha,
      aviso1_at: campos.aviso1 ? datetimeLocalAIso(campos.aviso1) : null,
      aviso2_at: campos.aviso2 ? datetimeLocalAIso(campos.aviso2) : null,
      aviso3_at: campos.aviso3 ? datetimeLocalAIso(campos.aviso3) : null,
      status: campos.status,
    }
    if (esNuevo) payload.created_by = user.id

    setBusy(true)
    const consulta = esNuevo
      ? supabase.from('retos').insert(payload).select('id').single()
      : supabase.from('retos').update(payload).eq('id', id).select('id').single()
    const { data, error } = await consulta
    setBusy(false)

    if (error) {
      console.error('No se pudo guardar el reto', error)
      setError(
        error.code === '23505'
          ? 'Ya existe un reto con ese slug.'
          : 'No se pudo guardar el reto. Probá de nuevo.',
      )
      return
    }
    if (esNuevo) navigate(`/admin/retos/${data.id}`, { replace: true })
    else setAviso('Cambios guardados.')
  }

  if (cargando) return <p>Cargando...</p>

  const resumen = resumenSesiones(sesiones)

  return (
    <form onSubmit={guardar} style={{ display: 'grid', gap: 18, maxWidth: 720 }}>
      <p style={{ margin: 0 }}>
        <Link to="/admin/retos">← Volver a retos</Link>
      </p>
      <h3 style={{ margin: 0 }}>{esNuevo ? 'Nuevo reto' : 'Editar reto'}</h3>
      {!esNuevo && (
        <p style={{ margin: 0, display: 'flex', gap: 16, flexWrap: 'wrap' }}>
          <Link to={`/admin/retos/${id}/inscriptos`}>Ver inscriptos y mails enviados →</Link>
          {campos.status === 'published' && (
            <Link to={`/retos/${campos.slug}`}>Ver la página pública →</Link>
          )}
        </p>
      )}

      <fieldset style={grupo}>
        <legend>
          <strong>Lo que se ve en la página</strong>
        </legend>

        <label>
          Título
          <input
            style={campo}
            value={campos.title}
            onChange={(e) => onTitleChange(e.target.value)}
            required
          />
        </label>

        <label>
          Subtítulo o promesa
          <input
            style={campo}
            value={campos.subtitle}
            onChange={(e) => set('subtitle', e.target.value)}
            placeholder="3 días para dar ese paso que venís postergando"
          />
        </label>

        <label>
          Dirección del reto (slug)
          <input
            style={campo}
            value={campos.slug}
            onChange={(e) => {
              set('slug', e.target.value)
              setSlugManual(true)
            }}
            required
          />
        </label>

        <label>
          Imagen de portada (dirección de la imagen)
          <input
            style={campo}
            value={campos.image_url}
            onChange={(e) => set('image_url', e.target.value)}
            placeholder="https://…/portada.jpg"
          />
        </label>
        {campos.image_url && (
          <img
            src={campos.image_url}
            alt="Portada del reto"
            style={{ width: '100%', maxHeight: 220, objectFit: 'cover' }}
          />
        )}

        <label>
          Descripción
          <textarea
            style={campo}
            rows={7}
            value={campos.description}
            onChange={(e) => set('description', e.target.value)}
            placeholder="Qué es el reto, para quién es, qué se lleva, qué tiene que preparar..."
          />
        </label>
      </fieldset>

      <fieldset style={grupo}>
        <legend>
          <strong>Los días del encuentro</strong>
        </legend>
        <p style={ayuda}>
          Cargá cada día con su horario. Si hay un link de Zoom, Meet o WhatsApp, pegalo acá.
        </p>

        {sesiones.map((sesion, indice) => (
          <div
            key={indice}
            style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'flex-end' }}
          >
            <label style={{ flex: '1 1 150px' }}>
              Día
              <input
                type="date"
                style={campo}
                value={sesion.fecha}
                onChange={(e) => setSesion(indice, 'fecha', e.target.value)}
              />
            </label>
            <label style={{ flex: '0 0 110px' }}>
              Hora
              <input
                type="time"
                style={campo}
                value={sesion.hora}
                onChange={(e) => setSesion(indice, 'hora', e.target.value)}
              />
            </label>
            <label style={{ flex: '2 1 220px' }}>
              Link para entrar (opcional)
              <input
                style={campo}
                value={sesion.link}
                onChange={(e) => setSesion(indice, 'link', e.target.value)}
                placeholder="https://zoom.us/…"
              />
            </label>
            <button
              type="button"
              onClick={() => quitarSesion(indice)}
              disabled={sesiones.length === 1}
              title="Quitar este día"
            >
              Quitar
            </button>
          </div>
        ))}

        <div>
          <button type="button" onClick={agregarSesion}>
            + Agregar otro día
          </button>
        </div>
        {resumen && <p style={{ margin: 0 }}>Se va a ver como “{resumen}”.</p>}
      </fieldset>

      <fieldset style={grupo}>
        <legend>
          <strong>Cómo es el encuentro</strong>
        </legend>
        <p style={ayuda}>Todo esto es opcional: si lo dejás vacío, no aparece en la página.</p>

        <label>
          Plataforma
          <input
            style={campo}
            value={campos.platform}
            onChange={(e) => set('platform', e.target.value)}
            placeholder="Zoom, Google Meet, WhatsApp o presencial"
          />
        </label>

        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <label style={{ flex: '1 1 160px' }}>
            Duración en minutos
            <input
              type="number"
              min="5"
              max="600"
              style={campo}
              value={campos.duration_min}
              onChange={(e) => set('duration_min', e.target.value)}
              placeholder="75"
            />
          </label>
          <label style={{ flex: '1 1 160px' }}>
            Cupo (vacío = sin cupo)
            <input
              type="number"
              min="1"
              style={campo}
              value={campos.capacity}
              onChange={(e) => set('capacity', e.target.value)}
              placeholder="Sin límite"
            />
          </label>
        </div>

        <label>
          Replay (si queda grabado)
          <input
            style={campo}
            value={campos.replay}
            onChange={(e) => set('replay', e.target.value)}
            placeholder="La grabación queda 48 h para quienes se anotaron"
          />
        </label>
      </fieldset>

      <fieldset style={grupo}>
        <legend>
          <strong>Después de anotarse</strong>
        </legend>

        <label>
          Link del grupo de WhatsApp
          <input
            style={campo}
            value={campos.whatsapp_url}
            onChange={(e) => set('whatsapp_url', e.target.value)}
            placeholder="https://chat.whatsapp.com/…"
          />
        </label>
        <p style={ayuda}>
          Si lo cargás, quien ya está anotado ve el botón para entrar al grupo. El mail de
          bienvenida también lo incluye.
        </p>

        <label>
          Título del mensaje de gracias
          <input
            style={campo}
            value={campos.thanks_title}
            onChange={(e) => set('thanks_title', e.target.value)}
            placeholder="Ya sos parte"
          />
        </label>

        <label>
          Texto del mensaje de gracias
          <textarea
            style={campo}
            rows={4}
            value={campos.thanks_text}
            onChange={(e) => set('thanks_text', e.target.value)}
            placeholder="Gracias por animarte. Te espero el…"
          />
        </label>
      </fieldset>

      <fieldset style={grupo}>
        <legend>
          <strong>Los tres avisos por mail</strong>
        </legend>
        <p style={ayuda}>
          Poné la fecha y la hora de cada aviso. Se mandan solos, a todos los anotados, dentro de
          la hora siguiente. Si dejás uno vacío, no se manda.
        </p>

        <label>
          Aviso 1
          <input
            type="datetime-local"
            style={campo}
            value={campos.aviso1}
            onChange={(e) => set('aviso1', e.target.value)}
          />
          {campos.aviso1 && <small>Sale el {fechaHoraLarga(datetimeLocalAIso(campos.aviso1))}.</small>}
        </label>

        <label>
          Aviso 2
          <input
            type="datetime-local"
            style={campo}
            value={campos.aviso2}
            onChange={(e) => set('aviso2', e.target.value)}
          />
          {campos.aviso2 && <small>Sale el {fechaHoraLarga(datetimeLocalAIso(campos.aviso2))}.</small>}
        </label>

        <label>
          Aviso 3
          <input
            type="datetime-local"
            style={campo}
            value={campos.aviso3}
            onChange={(e) => set('aviso3', e.target.value)}
          />
          {campos.aviso3 && <small>Sale el {fechaHoraLarga(datetimeLocalAIso(campos.aviso3))}.</small>}
        </label>

        <p style={ayuda}>
          Quien se anota después de la hora de un aviso no lo recibe: ya lo vio en la página. El
          mail de bienvenida sale siempre, al anotarse.
        </p>
      </fieldset>

      <fieldset style={grupo}>
        <legend>
          <strong>Estado</strong>
        </legend>
        <label>
          <select
            style={{ display: 'block' }}
            value={campos.status}
            onChange={(e) => set('status', e.target.value)}
          >
            <option value="draft">Borrador (nadie lo ve)</option>
            <option value="published">Publicado</option>
            <option value="archived">Archivado (no se muestra)</option>
          </select>
        </label>

        {campos.status === 'published' && (
          <p style={ayuda}>
            Al publicarlo, aparece en <code>/cursos/retos</code> y los que se anoten empiezan a
            recibir los mails.
          </p>
        )}
      </fieldset>

      {error && <p style={{ color: 'crimson', margin: 0 }}>{error}</p>}
      {aviso && <p style={{ color: 'green', margin: 0 }}>{aviso}</p>}
      <div>
        <button type="submit" disabled={busy}>
          {busy ? 'Guardando...' : 'Guardar'}
        </button>
      </div>
    </form>
  )
}
