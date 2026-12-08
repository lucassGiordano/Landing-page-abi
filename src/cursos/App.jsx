import { lazy, Suspense } from 'react'
import { Routes, Route, Navigate } from 'react-router-dom'
import { AuthProvider } from './context/AuthContext.jsx'
import Layout from './components/Layout.jsx'
import Login from './pages/Login.jsx'
import Registro from './pages/Registro.jsx'
import Recuperar from './pages/Recuperar.jsx'
import NuevaContrasena from './pages/NuevaContrasena.jsx'
import RequireAuth from './components/RequireAuth.jsx'
import RequireAdmin from './components/RequireAdmin.jsx'
import MisCursos from './pages/MisCursos.jsx'
import AdminLayout from './pages/admin/AdminLayout.jsx'
import CursosList from './pages/admin/CursosList.jsx'
import CursoForm from './pages/admin/CursoForm.jsx'
import ModulosPage from './pages/admin/ModulosPage.jsx'
import ContenidosPage from './pages/admin/ContenidosPage.jsx'
import ComprasPage from './pages/admin/ComprasPage.jsx'
import UsuariosPage from './pages/admin/UsuariosPage.jsx'
import Catalogo from './pages/Catalogo.jsx'
import CursoDetalle from './pages/CursoDetalle.jsx'
import Gracias from './pages/Gracias.jsx'
import Retos from './pages/Retos.jsx'
import RetoDetalle from './pages/RetoDetalle.jsx'
import RetosList from './pages/admin/RetosList.jsx'
import RetoForm from './pages/admin/RetoForm.jsx'
import RetoInscriptos from './pages/admin/RetoInscriptos.jsx'

// El aula (y el renderizador de Markdown) se descarga recién cuando un alumno
// abre una lección: no pesa en la carga del catálogo.
const CursoAlumno = lazy(() => import('./pages/CursoAlumno.jsx'))


export default function App() {
  return (
    <AuthProvider>
      <Routes>
        <Route element={<Layout />}>
          <Route path="/" element={<Catalogo />} />
          <Route path="/curso/:slug" element={<CursoDetalle />} />
          <Route path="/retos" element={<Retos />} />
          <Route path="/retos/:slug" element={<RetoDetalle />} />
          <Route path="/gracias" element={<Gracias />} />
          <Route path="/login" element={<Login />} />
          <Route path="/registro" element={<Registro />} />
          <Route path="/recuperar" element={<Recuperar />} />
          <Route path="/nueva-contrasena" element={<NuevaContrasena />} />
          <Route element={<RequireAuth />}>
          <Route path="/mis-cursos" element={<MisCursos />} />
          <Route path="/curso/:slug/aprender" element={
            <Suspense fallback={<p>Cargando el curso...</p>}>
              <CursoAlumno />
            </Suspense>
          } />
          </Route>
          <Route element={<RequireAdmin />}>
          <Route path="/admin" element={<AdminLayout />}>
          <Route index element={<Navigate to="cursos" replace />} />
          <Route path="cursos" element={<CursosList />} />
          <Route path="cursos/nuevo" element={<CursoForm key="nuevo" />} />
          <Route path="cursos/:id" element={<CursoForm key="editar" />} />
          <Route path="cursos/:id/modulos" element={<ModulosPage />} />
          <Route path="cursos/:id/modulos/:moduleId" element={<ContenidosPage />} />
          <Route path="compras" element={<ComprasPage />} />
          <Route path="usuarios" element={<UsuariosPage />} />
          <Route path="retos" element={<RetosList />} />
          <Route path="retos/nuevo" element={<RetoForm key="nuevo" />} />
          <Route path="retos/:id" element={<RetoForm key="editar" />} />
          <Route path="retos/:id/inscriptos" element={<RetoInscriptos />} />
          </Route>
          </Route>
          <Route path="*" element={<p>Página no encontrada</p>} />
        </Route>
      </Routes>
    </AuthProvider>
  )
}