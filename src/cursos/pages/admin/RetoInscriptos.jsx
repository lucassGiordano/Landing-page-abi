import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { supabase } from '../../lib/supabase.js'
import { fechaLarga } from '../../lib/retos.js'

const fechaHora = (valor) =>
  valor
    ? new Date(valor).toLocaleString('es-AR', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : ''

function Marca({ valor }) {
  if (!valor) return <span title="Todavía no salió">—</span>
  return (
    <span title={fechaHora(valor)} style={{ color: 'green' }}>
      ✓
    </span>
  )
}

export default function RetoInscriptos() {
  const { id } = useParams()
  const [reto, setReto] = useState(null)
  const [filas, setFilas] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelado = false

    async function cargar() {
      const { data: r, error: retoError } = await supabase
        .from('retos')
        .select('id, title, slug, fecha, status, aviso1_at, aviso2_at, aviso3_at')
        .eq('id', id)
        .single()

      if (cancelado) return
      if (retoError || !r) {
        setError('No se encontró el reto.')
        setFilas([])
        return
      }
      setReto(r)

      const { data: registros, error: regError } = await supabase
        .from('reto_registros')
        .select('id, user_id, created_at, bienvenida_at, aviso1_at, aviso2_at, aviso3_at')
        .eq('reto_id', id)
        .order('created_at', { ascending: false })

      if (cancelado) return
      if (regError) {
        console.error('No se pudieron cargar las anotaciones', regError)
        setError('No se pudieron cargar las anotaciones.')
        setFilas([])
        return
      }

      const ids = [...new Set((registros ?? []).map((x) => x.user_id))]
      let perfiles = new Map()
      if (ids.length) {
        const { data: p } = await supabase
          .from('profiles')
          .select('id, email, display_name')
          .in('id', ids)
        if (cancelado) return
        perfiles = new Map((p ?? []).map((x) => [x.id, x]))
      }

      setFilas(
        (registros ?? []).map((x) => ({
          ...x,
          email: perfiles.get(x.user_id)?.email ?? '',
          nombre: perfiles.get(x.user_id)?.display_name ?? '',
        })),
      )
    }

    cargar()
    return () => {
      cancelado = true
    }
  }, [id])

  const total = filas?.length ?? 0
  const conBienvenida = filas?.filter((f) => f.bienvenida_at).length ?? 0

  return (
    <div>
      <p style={{ margin: 0 }}>
        <Link to="/admin/retos">← Volver a retos</Link>
      </p>
      <h3 style={{ margin: '8px 0 0' }}>
        {reto ? `Inscriptos · ${reto.title}` : 'Inscriptos'}
      </h3>
      {reto && (
        <p style={{ margin: '4px 0 16px' }}>
          {fechaLarga(reto.fecha)} · {reto.status === 'published' ? 'Publicado' : 'Borrador'}
          <br />
          <small>
            Avisos:{' '}
            {[reto.aviso1_at, reto.aviso2_at, reto.aviso3_at]
              .map((a) => (a ? fechaHora(a) : '—'))
              .join(' · ')}
          </small>
        </p>
      )}

      {error && <p style={{ color: 'crimson' }}>{error}</p>}
      {filas === null && !error && <p>Cargando...</p>}
      {filas?.length === 0 && <p>Todavía no se anotó nadie.</p>}

      {total > 0 && (
        <p style={{ margin: '0 0 12px' }}>
          {total} anotados · {conBienvenida} con mail de bienvenida enviado
        </p>
      )}

      {total > 0 && (
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr style={{ textAlign: 'left' }}>
              <th>Nombre</th>
              <th>Email</th>
              <th>Se anotó</th>
              <th title="Mail de bienvenida">Bienvenida</th>
              <th title={reto?.aviso1_at ? `Programado: ${fechaHora(reto.aviso1_at)}` : 'Sin programar'}>
                Aviso 1
              </th>
              <th title={reto?.aviso2_at ? `Programado: ${fechaHora(reto.aviso2_at)}` : 'Sin programar'}>
                Aviso 2
              </th>
              <th title={reto?.aviso3_at ? `Programado: ${fechaHora(reto.aviso3_at)}` : 'Sin programar'}>
                Aviso 3
              </th>
            </tr>
          </thead>
          <tbody>
            {filas.map((f) => (
              <tr key={f.id} style={{ borderTop: '1px solid #ddd' }}>
                <td>{f.nombre || '—'}</td>
                <td>{f.email || '—'}</td>
                <td>{fechaHora(f.created_at)}</td>
                <td>
                  <Marca valor={f.bienvenida_at} />
                </td>
                <td>
                  <Marca valor={f.aviso1_at} />
                </td>
                <td>
                  <Marca valor={f.aviso2_at} />
                </td>
                <td>
                  <Marca valor={f.aviso3_at} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {total > 0 && (
        <p style={{ marginTop: 16, fontSize: '0.85rem' }}>
          Cada aviso sale solo dentro de la hora que cargaste en el reto. Si un mail figura sin
          enviar, se reintenta a la hora siguiente. Pasá el mouse por el ✓ para ver la fecha y hora
          del envío.
        </p>
      )}
    </div>
  )
}
