import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { supabase } from '../../lib/supabase.js'
import { useAuth } from '../../context/AuthContext.jsx'
import { slugify } from '../../lib/format.js'
import { fechaLarga, fechaParaInput, hoyART } from '../../lib/retos.js'

const SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/

export default function RetoForm() {
  const { id } = useParams()
  const esNuevo = !id
  const navigate = useNavigate()
  const { user } = useAuth()

  const [title, setTitle] = useState('')
  const [slug, setSlug] = useState('')
  const [slugManual, setSlugManual] = useState(false)
  const [description, setDescription] = useState('')
  const [fecha, setFecha] = useState('')
  const [status, setStatus] = useState('draft')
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
          setTitle(data.title)
          setSlug(data.slug)
          setSlugManual(true)
          setDescription(data.description ?? '')
          setFecha(fechaParaInput(data.fecha))
          setStatus(data.status)
        }
        setCargando(false)
      })
  }, [id, esNuevo])

  function onTitleChange(valor) {
    setTitle(valor)
    if (!slugManual) setSlug(slugify(valor))
  }

  async function guardar(e) {
    e.preventDefault()
    setError('')
    setAviso('')

    const t = title.trim()
    const s = slug.trim()
    if (!t) return setError('El título es obligatorio.')
    if (!SLUG_RE.test(s))
      return setError('El slug solo admite minúsculas, números y guiones (ej: reto-de-primavera).')
    if (!fecha) return setError('La fecha es obligatoria.')

    const payload = {
      title: t,
      slug: s,
      description: description.trim(),
      fecha,
      status,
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

  return (
    <form onSubmit={guardar} style={{ display: 'grid', gap: 12, maxWidth: 560 }}>
      <p style={{ margin: 0 }}>
        <Link to="/admin/retos">← Volver a retos</Link>
      </p>
      <h3 style={{ margin: 0 }}>{esNuevo ? 'Nuevo reto' : 'Editar reto'}</h3>
      {!esNuevo && (
        <p style={{ margin: 0 }}>
          <Link to={`/admin/retos/${id}/inscriptos`}>Ver inscriptos y mails enviados →</Link>
        </p>
      )}

      <label>
        Título
        <input
          style={{ display: 'block', width: '100%' }}
          value={title}
          onChange={(e) => onTitleChange(e.target.value)}
          required
        />
      </label>

      <label>
        Slug (parte de la dirección del reto)
        <input
          style={{ display: 'block', width: '100%' }}
          value={slug}
          onChange={(e) => {
            setSlug(e.target.value)
            setSlugManual(true)
          }}
          required
        />
      </label>

      <label>
        Fecha del reto
        <input
          type="date"
          min={hoyART()}
          style={{ display: 'block' }}
          value={fecha}
          onChange={(e) => setFecha(e.target.value)}
          required
        />
      </label>
      {fecha && <small>Se va a ver como “{fechaLarga(fecha)}”.</small>}

      <label>
        Descripción
        <textarea
          style={{ display: 'block', width: '100%' }}
          rows={7}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Qué es el reto, cómo se participa, qué tiene que llevar..."
        />
      </label>

      <label>
        Estado
        <select
          style={{ display: 'block' }}
          value={status}
          onChange={(e) => setStatus(e.target.value)}
        >
          <option value="draft">Borrador (nadie lo ve)</option>
          <option value="published">Publicado</option>
          <option value="archived">Archivado (no se muestra)</option>
        </select>
      </label>

      {status === 'published' && (
        <p style={{ margin: 0, fontSize: '0.85rem' }}>
          Al publicarlo, aparece en <code>/cursos/retos</code> y los que se anoten empiezan a
          recibir los mails.
        </p>
      )}

      {error && <p style={{ color: 'crimson', margin: 0 }}>{error}</p>}
      {aviso && <p style={{ color: 'green', margin: 0 }}>{aviso}</p>}
      <button type="submit" disabled={busy}>
        {busy ? 'Guardando...' : 'Guardar'}
      </button>
    </form>
  )
}
