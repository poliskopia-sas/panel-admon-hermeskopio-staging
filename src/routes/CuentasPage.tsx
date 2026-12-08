import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { supabase } from "../supabaseClient";
import { useDebouncedValue } from "../lib/useDebouncedValue";
import PaginationControls from "../components/PaginationControls";
import type { CuentaAdmin } from "../lib/types";

const PAGE_SIZE = 10;

// Suspender y levantar cuentas (R66). admin_buscar_cuentas busca por el
// correo de inicio de sesión o el username (el panel no lee auth.users ni
// personas directamente). Suspender usa suspender_cuenta y después pide el
// correo a la persona (send-moderacion-email).
export default function CuentasPage() {
  const [params] = useSearchParams();
  const [texto, setTexto] = useState(params.get("q") ?? "");
  const [soloSuspendidas, setSoloSuspendidas] = useState(false);
  const [page, setPage] = useState(1);
  const [cuentas, setCuentas] = useState<CuentaAdmin[] | null>(null);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const debounced = useDebouncedValue(texto, 300);

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debounced, soloSuspendidas, page]);

  async function load() {
    const { data, error: e } = await supabase.rpc("admin_buscar_cuentas", {
      p_texto: debounced.trim() || null,
      p_solo_suspendidas: soloSuspendidas,
      p_limit: PAGE_SIZE,
      p_offset: (page - 1) * PAGE_SIZE,
    });
    if (e) {
      setError(e.message);
      return;
    }
    const rows = (data as CuentaAdmin[]) ?? [];
    setError(null);
    setCuentas(rows);
    setTotal(rows[0]?.total_count ?? 0);
  }

  return (
    <section>
      <div className="mb-4 flex flex-wrap items-center gap-4">
        <input
          type="search"
          value={texto}
          onChange={(e) => {
            setTexto(e.target.value);
            setPage(1);
          }}
          placeholder="Buscar por correo o username…"
          className="w-full max-w-sm rounded border border-gray-300 px-3 py-2 text-sm focus:border-accent focus:outline-none"
        />
        <label className="flex items-center gap-2 text-sm text-gray-700">
          <input
            type="checkbox"
            checked={soloSuspendidas}
            onChange={(e) => {
              setSoloSuspendidas(e.target.checked);
              setPage(1);
            }}
          />
          Solo suspendidas
        </label>
      </div>

      {error && <p className="text-sm text-red-600">{error}</p>}
      {cuentas === null && !error && (
        <p className="text-sm text-gray-500">Cargando…</p>
      )}
      {cuentas?.length === 0 && !error && (
        <p className="text-sm text-gray-500">No se encontraron cuentas.</p>
      )}

      <ul className="space-y-3">
        {cuentas?.map((c) => (
          <CuentaItem key={c.id_persona} cuenta={c} onChange={load} />
        ))}
      </ul>

      {cuentas && cuentas.length > 0 && (
        <PaginationControls
          page={page}
          totalCount={total}
          pageSize={PAGE_SIZE}
          onPrev={() => setPage((p) => Math.max(1, p - 1))}
          onNext={() => setPage((p) => p + 1)}
        />
      )}
    </section>
  );
}

function CuentaItem({
  cuenta,
  onChange,
}: {
  cuenta: CuentaAdmin;
  onChange: () => Promise<void>;
}) {
  const [abierto, setAbierto] = useState(false);
  const [motivo, setMotivo] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function enviarCorreo(idSuspension: string) {
    const { data, error } = await supabase.functions.invoke(
      "send-moderacion-email",
      { body: { tipo: "suspension", id: idSuspension } },
    );
    return !error && Boolean(data?.sent);
  }

  async function suspender() {
    setBusy(true);
    setMessage(null);
    const { data: id, error } = await supabase.rpc("suspender_cuenta", {
      p_persona_id: cuenta.id_persona,
      p_motivo: motivo,
    });
    if (error) {
      setMessage(error.message);
      setBusy(false);
      return;
    }
    const enviado = await enviarCorreo(id as string);
    setMessage(
      enviado ? "Cuenta suspendida y persona notificada." : "Cuenta suspendida. El correo no se envió.",
    );
    setMotivo("");
    setAbierto(false);
    setBusy(false);
    await onChange();
  }

  async function reintentarCorreo() {
    if (!cuenta.id_suspension) return;
    setBusy(true);
    const enviado = await enviarCorreo(cuenta.id_suspension);
    setMessage(enviado ? "Correo enviado." : "El correo no se envió.");
    setBusy(false);
    await onChange();
  }

  async function levantar() {
    setBusy(true);
    setMessage(null);
    const { error } = await supabase.rpc("levantar_suspension", {
      p_persona_id: cuenta.id_persona,
    });
    setMessage(error ? error.message : "Suspensión levantada.");
    setBusy(false);
    await onChange();
  }

  return (
    <li className="rounded-lg border border-gray-200 bg-white p-4 text-sm shadow-sm">
      <div className="flex items-center justify-between gap-2">
        <div>
          <p className="font-medium text-gray-900">
            {cuenta.email_cuenta ?? "(sin correo)"}
          </p>
          <p className="text-xs text-gray-500">
            {cuenta.username ?? "—"}
            {cuenta.nombre_completo ? ` · ${cuenta.nombre_completo}` : ""}
          </p>
        </div>
        {cuenta.suspendida && (
          <span className="rounded bg-red-100 px-2 py-0.5 text-xs font-medium text-red-700">
            Suspendida
          </span>
        )}
      </div>

      {cuenta.suspendida ? (
        <div className="mt-2">
          <p className="text-xs text-gray-700">
            Motivo: {cuenta.motivo_suspension} ·{" "}
            {cuenta.suspendida_en &&
              new Date(cuenta.suspendida_en).toLocaleString("es-CO")}
          </p>
          {!cuenta.email_suspension_enviado && (
            <div className="mt-1 flex items-center gap-2 text-xs">
              <span className="text-red-600">Correo no enviado.</span>
              <button
                onClick={reintentarCorreo}
                disabled={busy}
                className="rounded bg-gray-200 px-2 py-0.5 font-medium hover:bg-gray-300"
              >
                Reintentar
              </button>
            </div>
          )}
          <button
            onClick={levantar}
            disabled={busy}
            className="mt-2 rounded bg-gray-800 px-3 py-1 text-xs font-medium text-white disabled:opacity-50"
          >
            Levantar suspensión
          </button>
        </div>
      ) : abierto ? (
        <div className="mt-2">
          <textarea
            value={motivo}
            onChange={(e) => setMotivo(e.target.value)}
            rows={2}
            className="mb-2 w-full rounded border border-gray-300 px-3 py-2 text-sm focus:border-accent focus:outline-none"
            placeholder="Motivo de la suspensión (se le envía a la persona)…"
          />
          <div className="flex gap-2">
            <button
              onClick={suspender}
              disabled={busy || motivo.trim().length === 0}
              className="rounded bg-red-600 px-3 py-1 text-xs font-medium text-white disabled:opacity-50"
            >
              Confirmar suspensión
            </button>
            <button
              onClick={() => setAbierto(false)}
              className="rounded bg-gray-200 px-3 py-1 text-xs font-medium hover:bg-gray-300"
            >
              Cancelar
            </button>
          </div>
        </div>
      ) : (
        <button
          onClick={() => setAbierto(true)}
          className="mt-2 text-xs text-red-600 hover:underline"
        >
          Suspender
        </button>
      )}

      {message && <p className="mt-2 text-xs text-gray-600">{message}</p>}
    </li>
  );
}
