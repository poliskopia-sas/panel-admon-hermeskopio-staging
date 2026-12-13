import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { supabase } from "../supabaseClient";
import { ultimoDiaDelPlazo, type AvisoBloqueo } from "../lib/types";

// Avisos antes del bloqueo abiertos (R65), los que vencen primero arriba.
// Un aviso vencido es el que ya permite bloquear sin causal grave; se
// decide en el detalle del negocio (bloquear, o cerrarlo como corregido o
// descartado). Lectura directa: "avisos_bloqueo: admin read" y el negocio
// embebido por "businesses: admin read".
export default function AvisosPage() {
  const [avisos, setAvisos] = useState<AvisoBloqueo[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      const { data, error: e } = await supabase
        .from("avisos_bloqueo")
        .select("*, businesses(nombre)")
        .eq("estado", "abierto")
        .order("vence_en", { ascending: true });
      if (e) {
        setError(e.message);
        return;
      }
      setAvisos((data as AvisoBloqueo[]) ?? []);
    })();
  }, []);

  const ahora = Date.now();

  return (
    <section>
      {error && <p className="text-sm text-red-600">{error}</p>}
      {avisos === null && !error && (
        <p className="text-sm text-gray-500">Cargando…</p>
      )}
      {avisos?.length === 0 && (
        <p className="text-sm text-gray-500">No hay avisos abiertos.</p>
      )}
      <ul className="space-y-3">
        {avisos?.map((a) => {
          const vencido = new Date(a.vence_en).getTime() <= ahora;
          return (
            <li key={a.id}>
              <Link
                to={`/negocio/${a.id_negocio}`}
                className="block rounded-lg border border-gray-200 bg-white p-4 text-sm shadow-sm hover:border-accent"
              >
                <div className="flex items-center justify-between">
                  <span className="font-medium text-gray-900">
                    {a.businesses?.nombre ?? "Negocio"}
                  </span>
                  <span
                    className={
                      vencido ? "text-xs text-red-700" : "text-xs text-gray-500"
                    }
                  >
                    {vencido ? "Vencido" : "Hasta el"}{" "}
                    {ultimoDiaDelPlazo(a.vence_en)}
                  </span>
                </div>
                <p className="mt-1 text-gray-700">{a.motivo}</p>
                {!a.email_enviado && (
                  <p className="mt-1 text-xs text-red-600">Correo no enviado.</p>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
