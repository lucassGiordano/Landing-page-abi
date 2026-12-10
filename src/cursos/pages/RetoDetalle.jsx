import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { supabase } from '../lib/supabase.js'
import { useAuth } from '../context/AuthContext.jsx'
import {
  avisosDe,
  cuandoEs,
  fechaHoraLarga,
  fechaLarga,
  resumenSesiones,
  sesionesNormalizadas,
} from '../lib/retos.js'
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
      .select(
        'id, slug, title, subtitle, description, fecha, image_url, platform, duration_min, capacity, replay, whatsapp_url, thanks_title, thanks_text, sessions, aviso1_at, aviso2_at, aviso3_at',
      )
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

  const sesiones = sesionesNormalizadas(reto.sessions)
  const avisos = avisosDe(reto)

  const datos = []
  if (reto.platform) datos.push(reto.platform)
  if (reto.duration_min) datos.push(`${reto.duration_min} minutos`)
  if (reto.capacity) datos.push(`Cupo: ${reto.capacity} personas`)
  if (reto.replay) datos.push(reto.replay)

  return (
    <article className="reto-detalle">
      <p>
        <Link to="/retos" className="back">
          ← Volver a retos
        </Link>
      </p>

      {reto.image_url && (
        <img className="reto-portada" src={reto.image_url} alt="" loading="lazy" />
      )}

      <p className="eyebrow">{cuandoEs(reto.fecha)}</p>
      <h2>{reto.title}</h2>
      {reto.subtitle && <p className="reto-detalle-sub">{reto.subtitle}</p>}
      <p className="reto-detalle-fecha">{resumenSesiones(reto.sessions, reto.fecha)}</p>

      {datos.length > 0 && (
        <ul className="reto-datos">
          {datos.map((dato) => (
            <li key={dato}>{dato}</li>
          ))}
        </ul>
      )}

      {error && <p className="reto-error">{error}</p>}

      <div className="reto-detalle-desc">{reto.description}</div>

      {sesiones.length > 0 && (
        <div className="reto-caja">
          <h3>Los días</h3>
          <ul>
            {sesiones.map((sesion, i) => (
              <li key={`${sesion.fecha}-${i}`}>
                {fechaLarga(sesion.fecha)}
                {sesion.hora ? ` · ${sesion.hora} h` : ''}
                {sesion.link && (
                  <>
                    {' · '}
                    <a href={sesion.link} target="_blank" rel="noreferrer">
                      Entrar
                    </a>
                  </>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {anotado ? (
        <div className="reto-grupo">
          <h3>{reto.thanks_title || 'Ya sos parte'}</h3>
          {reto.thanks_text && <p>{reto.thanks_text}</p>}
          {reto.whatsapp_url && (
            <a
              className="btn"
              href={reto.whatsapp_url}
              target="_blank"
              rel="noreferrer"
            >
              Entrar al grupo de WhatsApp
            </a>
          )}
        </div>
      ) : (
        <div className="reto-caja">
          <h3>Qué pasa cuando te anotás</h3>
          <ul>
            <li>Te llega un mail de bienvenida en el momento.</li>
            {avisos.map((iso) => (
              <li key={iso}>Un recordatorio el {fechaHoraLarga(iso)}.</li>
            ))}
            {avisos.length === 0 && <li>Te avisamos por mail antes del encuentro.</li>}
          </ul>
          <p className="reto-nota">
            Los mails van a la dirección de tu cuenta. Podés cancelar la anotación cuando quieras
            y no te escribimos más por este reto.
          </p>
        </div>
      )}

      <BotonReto reto={reto} anotado={anotado} onCambio={setAnotado} />
    </article>
  )
}
