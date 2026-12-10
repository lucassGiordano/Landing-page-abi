import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase.js'
import { useAuth } from '../context/AuthContext.jsx'
import { cuandoEs, hoyART, resumenSesiones, sesionesNormalizadas } from '../lib/retos.js'
import BotonReto from '../components/BotonReto.jsx'

export default function Retos() {
  const { user } = useAuth()
  const [retos, setRetos] = useState(null)
  const [anotados, setAnotados] = useState(() => new Set())
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelado = false
    supabase
      .from('retos')
      .select(
        'id, slug, title, subtitle, description, fecha, image_url, sessions, platform, duration_min, capacity',
      )
      .eq('status', 'published')
      .order('fecha', { ascending: true })
      .then(({ data, error }) => {
        if (cancelado) return
        if (error) {
          console.error('No se pudieron cargar los retos', error)
          setError('No pudimos cargar los retos. Probá de nuevo en un momento.')
        } else {
          // Un reto de varios días sigue abierto hasta el último.
          const hoy = hoyART()
          setRetos(
            (data ?? []).filter((r) => {
              const dias = sesionesNormalizadas(r.sessions)
              const ultimo = dias.length ? dias[dias.length - 1].fecha : r.fecha
              return ultimo >= hoy
            }),
          )
        }
      })
    return () => {
      cancelado = true
    }
  }, [])

  useEffect(() => {
    if (!user) {
      setAnotados(new Set())
      return
    }
    let cancelado = false
    supabase
      .from('reto_registros')
      .select('reto_id')
      .eq('user_id', user.id)
      .then(({ data, error }) => {
        if (cancelado) return
        if (error) {
          console.error('No se pudieron cargar tus anotaciones', error)
          return
        }
        setAnotados(new Set((data ?? []).map((r) => r.reto_id)))
      })
    return () => {
      cancelado = true
    }
  }, [user])

  function marcar(retoId, valor) {
    setAnotados((prev) => {
      const siguiente = new Set(prev)
      if (valor) siguiente.add(retoId)
      else siguiente.delete(retoId)
      return siguiente
    })
  }

  return (
    <div>
      <div className="page-head">
        <span className="eyebrow">Cuerpo Raíz · Retos</span>
        <h2>Retos</h2>
        <p>
          Encuentros con fecha. Te anotás con tu cuenta y te avisamos por mail antes de que
          empiecen, para que no se te pase.
        </p>
      </div>

      {error && <p className="reto-error">{error}</p>}
      {retos === null && !error && <p>Cargando...</p>}
      {retos?.length === 0 && (
        <p>Todavía no hay retos abiertos. Volvé a mirar en unos días.</p>
      )}

      {retos?.length > 0 && (
        <div className="retos-grid">
          {retos.map((reto) => (
            <article className="reto-card" key={reto.id}>
              {reto.image_url && (
                <img
                  className="reto-card-img"
                  src={reto.image_url}
                  alt=""
                  loading="lazy"
                />
              )}
              <p className="reto-cuando">{cuandoEs(reto.fecha)}</p>
              <h3>
                <Link to={`/retos/${reto.slug}`}>{reto.title}</Link>
              </h3>
              {reto.subtitle && <p className="reto-sub">{reto.subtitle}</p>}
              <p className="reto-dia">{resumenSesiones(reto.sessions, reto.fecha)}</p>
              <p className="reto-desc">{reto.description}</p>
              <BotonReto
                reto={reto}
                anotado={anotados.has(reto.id)}
                onCambio={(valor) => marcar(reto.id, valor)}
              />
            </article>
          ))}
        </div>
      )}
    </div>
  )
}
