import { useCallback, useEffect, useState } from "react";
import { supabase } from "../supabaseClient";
import {
  DOCUMENTO_LEGAL,
  fechaColombia,
  type VersionLegal,
} from "../lib/types";

// R60: qué versión de cada documento legal está vigente. Publicar la siguiente
// hace que todos los usuarios tengan que aceptarla para seguir usando la app,
// sin actualizarla. Se hace después de que el texto esté en la página, y no se
// puede deshacer desde el panel: una versión publicada nunca se retira.
const MENSAJES_ERROR: Record<string, string> = {
  LV001: "Ese documento no existe.",
  LV002: "Alguien ya publicó esa versión. Recarga la página.",
  "42501": "Solo un administrador puede hacer este cambio.",
};

export default function DocumentosLegalesPage() {
  const [versiones, setVersiones] = useState<VersionLegal[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  const cargar = useCallback(async () => {
    const { data, error: e } = await supabase
      .from("versiones_legales")
      .select("documento, version, publicada_en")
      .order("version", { ascending: false });
    if (e) {
      setError(e.message);
      return;
    }
    setVersiones((data as VersionLegal[]) ?? []);
  }, []);

  useEffect(() => {
    cargar();
  }, [cargar]);

  async function publicar(documento: string, version: number) {
    const doc = DOCUMENTO_LEGAL[documento];
    const antes = doc.url
      ? `Antes comprueba que ${doc.url} ya muestre la versión ${version}.`
      : "Antes tiene que estar publicada una versión de la app con el texto nuevo.";
    if (
      !window.confirm(
        `¿Publicar la versión ${version} de «${doc.nombre}»? Todos los usuarios tendrán que aceptarla para seguir usando la app, y no se puede deshacer.\n\n${antes}`,
      )
    ) {
      return;
    }
    setOcupado(true);
    setMensaje(null);
    const { error: e } = await supabase.rpc("publicar_version_legal", {
      p_documento: documento,
      p_version: version,
    });
    setOcupado(false);
    if (e) {
      setMensaje(MENSAJES_ERROR[e.code ?? ""] ?? e.message);
      return;
    }
    setMensaje(`Listo: la versión ${version} de «${doc.nombre}» está vigente.`);
    await cargar();
  }

  return (
    <section className="space-y-4">
      <p className="text-sm text-gray-600">
        Publica aquí una versión solo cuando su texto ya esté en la página. La
        app se la pide a cada usuario la próxima vez que la abra.
      </p>
      {error && <p className="text-sm text-red-600">{error}</p>}
      {mensaje && (
        <p role="status" className="text-sm text-gray-700">
          {mensaje}
        </p>
      )}
      {versiones === null && !error && (
        <p className="text-sm text-gray-500">Cargando…</p>
      )}

      {versiones && (
        <ul className="space-y-3">
          {Object.entries(DOCUMENTO_LEGAL).map(([documento, doc]) => {
            // Vienen de la mayor a la menor: la primera es la vigente.
            const vigente = versiones.find((v) => v.documento === documento);
            if (!vigente) return null;
            const siguiente = vigente.version + 1;
            return (
              <li
                key={documento}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-gray-200 bg-white p-4 text-sm shadow-sm"
              >
                <div>
                  <p className="font-medium text-gray-900">{doc.nombre}</p>
                  <p className="text-xs text-gray-600">
                    {vigente.version === 0
                      ? "Borrador (versión 0)"
                      : `Versión ${vigente.version}, vigente desde el ${fechaColombia(vigente.publicada_en)}`}
                  </p>
                </div>
                <button
                  disabled={ocupado}
                  onClick={() => publicar(documento, siguiente)}
                  className="rounded bg-accent px-3 py-1 text-xs text-white disabled:opacity-50"
                >
                  Publicar versión {siguiente}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
