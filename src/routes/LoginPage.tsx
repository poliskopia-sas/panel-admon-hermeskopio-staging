import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "../supabaseClient";

// Misma cuenta que la app principal de Hermeskopio: un admin es una persona
// normal (fila en `personas`, vía Supabase Auth) cuyo id además aparece en
// `admins`. No hay un sistema de autenticación separado para el panel.
//
// Se entra solo con Google. El formulario de correo y contraseña dejó de
// servir cuando Supabase empezó a exigir Turnstile para iniciar sesión con
// contraseña (N12): el panel no envía ese token, así que todo intento
// fallaba como «credenciales incorrectas». Además la cuenta de
// administrador entra con Google y no tiene contraseña.
//
// Google devuelve al usuario a esta misma dirección con `?code=` (flujo
// PKCE, ver supabaseClient.ts); supabase-js cambia ese código por la sesión
// al cargar. Al montarse, si ya hay sesión, esta pantalla comprueba
// is_admin() y entra o cierra la sesión con el aviso.
export default function LoginPage() {
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();

  useEffect(() => {
    let cancelled = false;

    async function revisarSesion() {
      const { data } = await supabase.auth.getSession();
      if (cancelled) return;
      if (!data.session) {
        // Google pudo devolver un error en la dirección (cuenta cancelada…).
        const errorGoogle = new URLSearchParams(window.location.search).get(
          "error_description",
        );
        if (errorGoogle) setError("No se pudo entrar con Google.");
        setLoading(false);
        return;
      }
      const { data: isAdmin } = await supabase.rpc("is_admin");
      if (cancelled) return;
      if (isAdmin) {
        navigate("/reportes/negocios", { replace: true });
        return;
      }
      await supabase.auth.signOut();
      if (cancelled) return;
      setError("Tu cuenta no tiene permiso de administrador.");
      setLoading(false);
    }

    revisarSesion();
    return () => {
      cancelled = true;
    };
  }, [navigate]);

  async function entrarConGoogle() {
    setError(null);
    setLoading(true);
    const { error: oauthError } = await supabase.auth.signInWithOAuth({
      provider: "google",
      // La raíz del panel (sin el `#/login` de HashRouter): es la dirección
      // que Supabase tiene permitida para volver.
      options: { redirectTo: window.location.origin + window.location.pathname },
    });
    if (oauthError) {
      setError("No se pudo entrar con Google.");
      setLoading(false);
    }
    // Si no hay error, el navegador ya se fue a Google.
  }

  return (
    <div className="flex min-h-screen items-center justify-center">
      <div className="w-full max-w-sm rounded-lg bg-white p-8 shadow">
        <h1 className="mb-6 text-xl font-semibold text-gray-900">
          Panel de administración — Hermeskopio
        </h1>

        {error && <p className="mb-4 text-sm text-red-600">{error}</p>}

        <button
          type="button"
          onClick={entrarConGoogle}
          disabled={loading}
          className="w-full rounded bg-accent py-2 text-sm font-medium text-white disabled:opacity-50"
        >
          {loading ? "Ingresando…" : "Entrar con Google"}
        </button>
      </div>
    </div>
  );
}
