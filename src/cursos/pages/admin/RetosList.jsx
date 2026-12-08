import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../../lib/supabase.js'
import { cuandoEs, fechaLarga } from '../../lib/retos.js'

export default function RetosList() {
  const [retos, setRetos] = useState(null)
  const [error, setError] = useState('')

  async function cargar() {
    const { data, error } = await supabase
      .from('retos')
      .select('id, title, slug, fecha, status, reto_registros(count)')
      .order('fecha', { ascending: false })

    if (error) {
      console.error('No se pudieron cargar los retos', error)
      setError('No se pudieron cargar los retos.')
    } else {
      setRetos(data)
    }
  }

  useEffect(() => {
    cargar()
  }, [])

  async function cambiarEstado(reto) {
    setError('')
    const nuevo = reto.status === 'published' ? 'draft' : 'published'
    const { error } = await supabase.from('retos').update({ status: nuevo }).eq('id', reto.id)
    if (error) {
      console.error('No se pudo cambiar el estado', error)
      setError('No se pudo cambiar el estado.')
    } else {
      cargar()
    }
  }

  async function eliminar(reto) {
    if (
      !window.confirm(
        `¿Eliminar "${reto.title}"? Se borran también las anotaciones y el historial de mails de ese reto.`,
      )
    )
      return
    setError('')
    const { error } = await supabase.from('retos').delete().eq('id', reto.id)
    if (error) {
      console.error('No se pudo eliminar el reto', error)
      setError('No se pudo eliminar el reto.')
      return
    }
    cargar()
  }

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <h3>Retos</h3>
        <Link to="/admin/retos/nuevo">+ Nuevo reto</Link>
      </div>

      {error && <p style={{ color: 'crimson' }}>{error}</p>}
      {retos === null && !error && <p>Cargando...</p>}
      {retos?.length === 0 && <p>Todavía no hay retos. Creá el primero.</p>}

      {retos?.length > 0 && (
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr style={{ textAlign: 'left' }}>
              <th>Título</th>
              <th>Fecha</th>
              <th>Estado</th>
              <th>Anotados</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {retos.map((r) => {
              const anotados = r.reto_registros?.[0]?.count ?? 0
              return (
                <tr key={r.id} style={{ borderTop: '1px solid #ddd' }}>
                  <td>{r.title}</td>
                  <td>
                    {fechaLarga(r.fecha)}
                    <br />
                    <small>{cuandoEs(r.fecha)}</small>
                  </td>
                  <td>{r.status === 'published' ? 'Publicado' : 'Borrador'}</td>
                  <td>
                    <Link to={`/admin/retos/${r.id}/inscriptos`}>{anotados}</Link>
                  </td>
                  <td style={{ display: 'flex', gap: 8, padding: '6px 0', flexWrap: 'wrap' }}>
                    <Link to={`/admin/retos/${r.id}`}>Editar</Link>
                    <Link to={`/admin/retos/${r.id}/inscriptos`}>Inscriptos</Link>
                    <button onClick={() => cambiarEstado(r)}>
                      {r.status === 'published' ? 'Despublicar' : 'Publicar'}
                    </button>
                    <button onClick={() => eliminar(r)}>Eliminar</button>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      )}
    </div>
  )
}
