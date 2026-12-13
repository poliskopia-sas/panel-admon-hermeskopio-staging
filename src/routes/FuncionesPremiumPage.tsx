import { useCallback, useEffect, useState } from "react";
import { supabase } from "../supabaseClient";
import {
  FUNCION_PREMIUM_LABELS,
  fechaColombia,
  inicioDelDiaColombia,
  primerDiaProgramable,
  type AvisoCondiciones,
  type FuncionPremium,
} from "../lib/types";

// A.14.4 a A.14.8: desde cuándo cada función exige el plan premium.
//
// Pasar una función a pago es programar una fecha con al menos 30 días de
// anticipación (el servidor rechaza menos, FP002); el cambio ocurre solo ese
// día. El mismo día que se programa se publica la versión nueva de los
// términos y se envía el aviso por correo, que deja una fila por
// destinatario. Volver una función gratis, o cancelar un cambio programado,
// se puede siempre.
type Estado = "gratis" | "programado" | "premium";

function estadoDe(f: FuncionPremium, ahora: number): Estado {
  if (!f.premium_desde) return "gratis";
  return new Date(f.premium_desde).getTime() > ahora ? "programado" : "premium";
}

const MENSAJES_ERROR: Record<string, string> = {
  FP002: "El cambio necesita al menos 30 días de aviso.",
  FP001: "Esa función no existe.",
  "42501": "Solo un administrador puede hacer este cambio.",
};

export default function FuncionesPremiumPage() {
  const [funciones, setFunciones] = useState<FuncionPremium[] | null>(null);
  const [avisos, setAvisos] = useState<AvisoCondiciones[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [fechas, setFechas] = useState<Record<string, string>>({});
  const [versiones, setVersiones] = useState<Record<string, string>>({});
  const [ocupado, setOcupado] = useState(false);

  const cargar = useCallback(async () => {
    const [{ data, error: e1 }, { data: av, error: e2 }] = await Promise.all([
      supabase.from("funciones_premium").select("*").order("funcion"),
      supabase.rpc("admin_avisos_condiciones"),
    ]);
    if (e1 || e2) {
      setError((e1 ?? e2)!.message);
      return;
    }
    setFunciones((data as FuncionPremium[]) ?? []);
    setAvisos((av as AvisoCondiciones[]) ?? []);
  }, []);

  useEffect(() => {
    cargar();
  }, [cargar]);

  async function programar(funcion: string, desde: string | null) {
    setOcupado(true);
    setMensaje(null);
    const { error: e } = await supabase.rpc("programar_funcion_premium", {
      p_funcion: funcion,
      p_desde: desde,
    });
    setOcupado(false);
    if (e) {
      setMensaje(MENSAJES_ERROR[e.code ?? ""] ?? e.message);
      return;
    }
    setMensaje(
      desde
        ? `Cambio programado. Publica hoy la versión nueva de los términos y envía el aviso.`
        : "Listo: la función quedó gratis.",
    );
    await cargar();
  }

  async function enviarAviso(funcion: string) {
    const version = Number(versiones[funcion]);
    if (!Number.isInteger(version) || version < 1) {
      setMensaje("Escribe la versión de los términos que anuncia el cambio.");
      return;
    }
    setOcupado(true);
    setMensaje(null);
    const { data, error: e } = await supabase.functions.invoke(
      "send-aviso-condiciones",
      { body: { funcion, version_terminos: version } },
    );
    setOcupado(false);
    if (e || !data) {
      setMensaje("No se pudo enviar el aviso. Intenta de nuevo: solo se envía a quien no lo recibió.");
      return;
    }
    setMensaje(
      `Aviso enviado: ${data.enviados} correos enviados, ${data.fallidos} fallidos, de ${data.destinatarios} destinatarios.`,
    );
    await cargar();
  }

  const ahora = Date.now();
  const minimo = primerDiaProgramable();

  return (
    <section className="space-y-6">
      {error && <p className="text-sm text-red-600">{error}</p>}
      {mensaje && (
        <p role="status" className="text-sm text-gray-700">
          {mensaje}
        </p>
      )}
      {funciones === null && !error && (
        <p className="text-sm text-gray-500">Cargando…</p>
      )}

      <ul className="space-y-3">
        {funciones?.map((f) => {
          const estado = estadoDe(f, ahora);
          return (
            <li
              key={f.funcion}
              className="rounded-lg border border-gray-200 bg-white p-4 text-sm shadow-sm"
            >
              <div className="flex items-center justify-between">
                <span className="font-medium text-gray-900">
                  {FUNCION_PREMIUM_LABELS[f.funcion] ?? f.funcion}
                </span>
                <span className="text-xs text-gray-600">
                  {estado === "gratis" && "Gratis"}
                  {estado === "programado" &&
                    `Pasa a premium el ${fechaColombia(f.premium_desde!)}`}
                  {estado === "premium" &&
                    `Premium desde el ${fechaColombia(f.premium_desde!)}`}
                </span>
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-2">
                <label className="text-xs text-gray-600">
                  Pasar a premium el{" "}
                  <input
                    type="date"
                    aria-label={`Fecha para ${f.funcion}`}
                    min={minimo}
                    value={fechas[f.funcion] ?? ""}
                    onChange={(e) =>
                      setFechas({ ...fechas, [f.funcion]: e.target.value })
                    }
                    className="rounded border border-gray-300 px-2 py-1"
                  />
                </label>
                <button
                  disabled={ocupado || !fechas[f.funcion]}
                  onClick={() =>
                    programar(f.funcion, inicioDelDiaColombia(fechas[f.funcion]))
                  }
                  className="rounded bg-accent px-3 py-1 text-xs text-white disabled:opacity-50"
                >
                  Programar
                </button>
                {estado !== "gratis" && (
                  <button
                    disabled={ocupado}
                    onClick={() => {
                      if (
                        window.confirm(
                          estado === "programado"
                            ? "¿Cancelar el cambio programado? La función sigue gratis."
                            : "¿Volver gratis esta función desde ya?",
                        )
                      ) {
                        programar(f.funcion, null);
                      }
                    }}
                    className="rounded border border-gray-300 px-3 py-1 text-xs text-gray-700 disabled:opacity-50"
                  >
                    {estado === "programado" ? "Cancelar cambio" : "Volver gratis"}
                  </button>
                )}
              </div>

              {estado === "programado" && (
                <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-gray-100 pt-3">
                  <label className="text-xs text-gray-600">
                    Versión de los términos que lo anuncia{" "}
                    <input
                      type="number"
                      min={1}
                      aria-label={`Versión de los términos para ${f.funcion}`}
                      value={versiones[f.funcion] ?? ""}
                      onChange={(e) =>
                        setVersiones({ ...versiones, [f.funcion]: e.target.value })
                      }
                      className="w-16 rounded border border-gray-300 px-2 py-1"
                    />
                  </label>
                  <button
                    disabled={ocupado}
                    onClick={() => enviarAviso(f.funcion)}
                    className="rounded bg-accent px-3 py-1 text-xs text-white disabled:opacity-50"
                  >
                    Enviar aviso por correo
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ul>

      {avisos.length > 0 && (
        <div>
          <h2 className="mb-2 text-sm font-semibold text-gray-900">
            Avisos enviados
          </h2>
          <ul className="space-y-2">
            {avisos.map((a) => (
              <li
                key={a.id}
                className="rounded border border-gray-200 bg-white p-3 text-xs text-gray-700"
              >
                {FUNCION_PREMIUM_LABELS[a.funcion] ?? a.funcion}: premium desde el{" "}
                {fechaColombia(a.premium_desde)}, términos v{a.version_terminos}.
                Enviado el {fechaColombia(a.creado_en)}: {a.enviados} de{" "}
                {a.destinatarios} correos
                {a.fallidos > 0 && (
                  <span className="text-red-600"> ({a.fallidos} fallidos)</span>
                )}
                .
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
