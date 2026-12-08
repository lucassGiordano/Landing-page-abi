import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { supabase } from '../lib/supabase.js'
import { useAuth } from '../context/AuthContext.jsx'
import { cuandoEs, fechaLarga, sumarDias } from '../lib/retos.js'
import BotonReto from '../components/BotonReto.jsx'

export default function RetoDetalle() {
  const { slug } = useParams()
  const { user } = useAuth()
  const [reto, setReto] = useState(undefined) // undefined = cargando, null = no existe
  const [anotado, setAnotado] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelado = false
    supabase
      .from('retos')
      .select('id, slug, title, description, fecha')
      .eq('slug', slug)
      .eq('status', 'published')
      .maybeSingle()
      .then(({ data, error }) => {
        if (cancelado) return
        if (error) {
          console.error('No se pudo cargar el reto', error)
          setError('No pudimos cargar el reto. Probá de nuevo en un momento.')
        }
        setReto(data ?? null)
      })
    return () => {
      cancelado = true
    }
  }, [slug])

  useEffect(() => {
    if (!user || !reto) return
    let cancelado = false
    supabase
      .from('reto_registros')
      .select('reto_id')
      .eq('reto_id', reto.id)
      .eq('user_id', user.id)
      .maybeSingle()
      .then(({ data, error }) => {
        if (cancelado) return
        if (error) {
          console.error('No se pudo verificar tu anotación', error)
          return
        }
        setAnotado(Boolean(data))
      })
    return () => {
      cancelado = true
    }
  }, [user, reto])

  if (reto === undefined) return <p>Cargando...</p>

  if (reto === null) {
    return (
      <div className="course-detail">
        <h2>Reto no encontrado</h2>
        {error && <p className="reto-error">{error}</p>}
        <Link to="/retos" className="back">
          ← Volver a retos
        </Link>
      </div>
    )
  }

  return (
    <article className="reto-detalle">
      <p>
        <Link to="/retos" className="back">
          ← Volver a retos
        </Link>
      </p>

      <p className="eyebrow">{cuandoEs(reto.fecha)}</p>
      <h2>{reto.title}</h2>
      <p className="reto-detalle-fecha">{fechaLarga(reto.fecha)}</p>

      {error && <p className="reto-error">{error}</p>}

      <div className="reto-detalle-desc">{reto.description}</div>

      <div className="reto-caja">
        <h3>Qué pasa cuando te anotás</h3>
        <ul>
          <li>Te llega un mail de bienvenida en el momento.</li>
          <li>
            Otro recordatorio una semana antes, el {fechaLarga(sumarDias(reto.fecha, -7))}.
          </li>
          <li>Y uno más el mismo día del reto.</li>
        </ul>
        <p className="reto-nota">
          Los tres mails van a la dirección de tu cuenta. Podés cancelar la anotación cuando
          quieras y no te escribimos más por este reto.
        </p>
      </div>

      <BotonReto reto={reto} anotado={anotado} onCambio={setAnotado} />
    </article>
  )
}
