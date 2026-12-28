import { NavLink, Outlet, useNavigate } from "react-router-dom";
import { supabase } from "../supabaseClient";

const TABS = [
  { to: "/reportes/negocios", label: "Negocios Reportados" },
  { to: "/reportes/necesidades", label: "Necesidades Reportadas" },
  { to: "/reportes/problemas", label: "Problemas Reportados" },
  // A.11: contenido reportado (R63/R64), avisos antes del bloqueo (R65) y
  // cuentas para suspender (R66).
  { to: "/reportes/contenido", label: "Contenido Reportado" },
  { to: "/reportes/avisos", label: "Avisos" },
  { to: "/reportes/cuentas", label: "Cuentas" },
  // A.14.4: desde cuándo cada función exige el plan premium.
  { to: "/reportes/premium", label: "Funciones premium" },
  // R60: qué versión de los documentos legales tienen que aceptar todos.
  { to: "/reportes/legales", label: "Documentos legales" },
  // R68: quién refirió cada negocio y cuánto se le paga.
  { to: "/reportes/referidos", label: "Referidos" },
];

// Layout compartido por las pestañas del panel — rutas propias (no estado
// de tab en memoria) para que cada una sea refrescable/deep-linkable, igual
// que el resto de pantallas del panel. "Cerrar sesión" vive acá porque
// antes estaba solo en ReportsListPage y ahora aplica a todas las pestañas.
export default function ReportsLayout() {
  const navigate = useNavigate();

  // Con el router, no con window.location: el panel vive bajo
  // /panel-admon-hermeskopio-{staging,prod}/ y usa HashRouter, así que su
  // login es …/#/login. Un "/login" absoluto iba a la raíz de GitHub Pages
  // (404).
  async function handleLogout() {
    await supabase.auth.signOut();
    navigate("/login", { replace: true });
  }

  return (
    <div className="mx-auto max-w-3xl p-6">
      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-xl font-semibold text-gray-900">
          Panel de administración
        </h1>
        <button
          onClick={handleLogout}
          className="text-sm text-gray-500 hover:underline"
        >
          Cerrar sesión
        </button>
      </div>

      <nav className="mb-6 flex flex-wrap gap-1 border-b border-gray-200">
        {TABS.map((tab) => (
          <NavLink
            key={tab.to}
            to={tab.to}
            className={({ isActive }) =>
              `-mb-px border-b-2 px-4 py-2 text-sm font-medium ${
                isActive
                  ? "border-accent text-accent"
                  : "border-transparent text-gray-500 hover:text-gray-700"
              }`
            }
          >
            {tab.label}
          </NavLink>
        ))}
      </nav>

      <Outlet />
    </div>
  );
}
