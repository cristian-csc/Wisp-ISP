
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router';
import { ThemeProvider } from 'src/components/provider/theme-provider';
import { Toaster } from 'src/components/ui/sonner';
import FullLayout from 'src/layouts/full/FullLayout';
import Dashboard from 'src/views/dashboard/Dashboard';
import Clientes from 'src/views/clientes/Clientes';
import ClienteDetail from 'src/views/clientes/ClienteDetail';
import ClientesSatelital from 'src/views/clientes/ClientesSatelital';
import ClienteSatelitalDetail from 'src/views/clientes/ClienteSatelitalDetail';
import Zonas from 'src/views/zonas/Zonas';
import ZonaDetail from 'src/views/zonas/ZonaDetail';
import CajasNap from 'src/views/cajasnap/CajasNap';
import CajaNapZona from 'src/views/cajasnap/CajaNapZona';
import Onus from 'src/views/onus/Onus';
import Materiales from 'src/views/materiales/Materiales';
import Averias from 'src/views/averias/Averias';
import AveriaZonaDetail from 'src/views/averias/AveriaZonaDetail';
import Retiros from 'src/views/retiros/Retiros';
import RetiroZonaDetail from 'src/views/retiros/RetiroZonaDetail';
import Usuarios from 'src/views/usuarios/Usuarios';
import Planes from 'src/views/planes/Planes';
import Pagos from 'src/views/pagos/Pagos';
import Gastos from 'src/views/gastos/Gastos';
import GastoZonaDetail from 'src/views/gastos/GastoZonaDetail';
import ConfiguracionWhatsapp from 'src/views/configuracion/ConfiguracionWhatsapp';
import RolesModulos from 'src/views/configuracion/RolesModulos';
import ModulosPadre from 'src/views/configuracion/ModulosPadre';
import ReporteCaja from 'src/views/finanzas/ReporteCaja';
import ReporteInstalaciones from 'src/views/finanzas/ReporteInstalaciones';
import Perfil from 'src/views/perfil/Perfil';
import Jornadas from 'src/views/jornadas/Jornadas';
import Unidades from 'src/views/flota/Unidades';
import Combustible from 'src/views/flota/Combustible';
import GastosFlota from 'src/views/flota/Gastos';
import { isAuthenticated } from 'src/lib/api';
import Login from 'src/views/auth/Login';

/** Sin sesión se va al login del panel, recordando a dónde quería entrar para
 *  devolverlo ahí después de autenticarse. */
function ProtectedLayout({ children }: { children: React.ReactNode }) {
  const location = useLocation();
  return isAuthenticated() ? (
    <>{children}</>
  ) : (
    <Navigate to="/login" replace state={{ desde: location.pathname + location.search }} />
  );
}

function App() {
  return (
    <ThemeProvider defaultTheme="light" storageKey="wisp-ui-theme">
      <Toaster />
      <BrowserRouter basename="/app">
        <Routes>
          {/* La portada pública es el sitio estático de web/; el panel empieza
              en el dashboard y, sin sesión, en su propio login. */}
          <Route
            path="/"
            element={<Navigate to={isAuthenticated() ? '/dashboard' : '/login'} replace />}
          />
          <Route path="/login" element={<Login />} />

          {/* ProtectedLayout exige sesión. El permiso por rol lo comprueba
              FullLayout, que envuelve la pantalla con <RutaPermitida>. */}
          <Route
            element={
              <ProtectedLayout>
                <FullLayout />
              </ProtectedLayout>
            }
          >
            <Route path="/dashboard" element={<Dashboard />} />

            {/* Tres secciones separadas: fibra, inalámbrico y satelital.
                `/clientes` se mantiene por compatibilidad con enlaces guardados
                y con el panel, que enlaza ahí desde varias tarjetas. */}
            <Route path="/clientes" element={<Clientes />} />
            <Route path="/clientes/fibra" element={<Clientes tipo="fibra_optica" initialFilter="activo" />} />
            <Route path="/clientes/inalambricos" element={<Clientes tipo="inalambrico" initialFilter="activo" />} />
            <Route path="/clientes/pendientes" element={<Clientes initialFilter="pendiente_aprobacion" />} />
            <Route path="/clientes/:id" element={<ClienteDetail />} />
            <Route path="/clientes-satelital" element={<ClientesSatelital />} />
            <Route path="/clientes-satelital/:id" element={<ClienteSatelitalDetail />} />

            <Route path="/zonas" element={<Zonas />} />
            <Route path="/zonas/:id" element={<ZonaDetail />} />

            <Route path="/cajas-nap" element={<CajasNap />} />
            <Route path="/cajas-nap/zona/:zonaId" element={<CajaNapZona />} />

            <Route path="/onus" element={<Onus />} />
            <Route path="/materiales" element={<Materiales />} />
            <Route path="/averias" element={<Averias />} />
            <Route path="/averias/zona/:zonaId" element={<AveriaZonaDetail />} />
            <Route path="/ordenes-retiro" element={<Retiros />} />
            <Route path="/ordenes-retiro/zona/:zonaId" element={<RetiroZonaDetail />} />
            <Route path="/usuarios" element={<Usuarios />} />
            <Route path="/planes" element={<Planes />} />
            <Route path="/pagos" element={<Pagos />} />
            <Route path="/gastos" element={<Gastos />} />
            <Route path="/gastos/zona/:zonaId" element={<GastoZonaDetail />} />
            <Route path="/configuracion/whatsapp" element={<ConfiguracionWhatsapp />} />
            <Route path="/configuracion/roles" element={<RolesModulos />} />
            <Route path="/configuracion/modulos-padre" element={<ModulosPadre />} />
            <Route path="/finanzas/reporte-caja" element={<ReporteCaja />} />
            <Route path="/finanzas/reporte-instalaciones" element={<ReporteInstalaciones />} />
            <Route path="/jornadas" element={<Jornadas />} />
            <Route path="/unidades" element={<Unidades />} />
            <Route path="/combustible" element={<Combustible />} />
            <Route path="/gastos-vehiculo" element={<GastosFlota />} />
            <Route path="/perfil" element={<Perfil />} />
          </Route>

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </ThemeProvider>
  );
}

export default App;
