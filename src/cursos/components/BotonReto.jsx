import { useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { supabase } from '../lib/supabase.js'
import { useAuth } from '../context/AuthContext.jsx'
import { diasPara, sesionesNormalizadas } from '../lib/retos.js'

// Botón de anotarse / darse de baja. Se usa igual en la lista y en el detalle.
export default function BotonReto({ reto, anotado, onCambio }) {
  const { user } = useAuth()
  const location = useLocation()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [aviso, setAviso] = useState('')

  const dias = sesionesNormalizadas(reto.sessions)
  const ultimoDia = dias.length ? dias[dias.length - 1].fecha : reto.fecha
  const paso = diasPara(ultimoDia) < 0

  async function anotarse() {
    setError('')
    setAviso('')
    setBusy(true)

    const { error } = await supabase
      .from('reto_registros')
      .insert({ reto_id: reto.id, user_id: user.id })

    // 23505 = ya estaba anotado (doble clic o dos pestañas). No es un error real.
    if (error && error.code !== '23505') {
      console.error('No se pudo anotar al reto', error)
      setBusy(false)
      setError('No pudimos anotarte. Probá de nuevo en un momento.')
      return
    }

    onCambio(true)
    setAviso('Quedaste anotado. Te mandamos un mail de bienvenida.')

    // El mail de bienvenida va aparte: si falla, la anotación ya quedó guardada
    // y el cron lo reintenta al día siguiente.
    await supabase.functions.invoke('retos-bienvenida', { body: { retoId: reto.id } })
    setBusy(false)
  }

  async function darseDeBaja() {
    if (!window.confirm('¿Cancelar tu anotación? No vas a recibir los recordatorios por mail.')) return
    setError('')
    setAviso('')
    setBusy(true)

    const { error } = await supabase
      .from('reto_registros')
      .delete()
      .eq('reto_id', reto.id)
      .eq('user_id', user.id)

    setBusy(false)
    if (error) {
      console.error('No se pudo cancelar la anotación', error)
      setError('No pudimos cancelar la anotación. Probá de nuevo en un momento.')
      return
    }
    onCambio(false)
  }

  if (paso) return <p className="reto-paso">Este reto ya pasó.</p>

  if (!user) {
    return (
      <Link
        className="btn"
        to="/login"
        state={{ from: location.pathname }}
      >
        Ingresá para anotarte
      </Link>
    )
  }

  return (
    <div className="reto-accion">
      {anotado ? (
        <>
          <p className="reto-anotado">✓ Ya estás anotado</p>
          <button type="button" className="reto-baja" onClick={darseDeBaja} disabled={busy}>
            {busy ? 'Cancelando...' : 'Cancelar anotación'}
          </button>
        </>
      ) : (
        <button type="button" className="btn" onClick={anotarse} disabled={busy}>
          {busy ? 'Anotándote...' : 'Anotarme'}
        </button>
      )}
      {aviso && <p className="reto-aviso">{aviso}</p>}
      {error && <p className="reto-error">{error}</p>}
    </div>
  )
}
