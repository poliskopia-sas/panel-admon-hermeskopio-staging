import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { supabase } from "../supabaseClient";
import PaginationControls from "../components/PaginationControls";
import {
  COLUMNA_CONTENIDO,
  REPORT_REASON_LABELS,
  TIPO_CONTENIDO_LABELS,
  type ContenidoReportado,
  type Report,
  type TipoContenido,
} from "../lib/types";

const PAGE_SIZE = 10;

// Vacantes, comentarios y posts reportados (R63), uno por fila, con su
// texto: admin_list_contenido_reportado lo trae server-side porque el
// administrador no siempre puede leerlo por la tabla. Ocultar (R64) usa
// ocultar_contenido y después pide el correo al autor
// (send-moderacion-email); restaurar usa restaurar_contenido.
export default function ContenidoReportadoPage() {
  const [tipo, setTipo] = useState<TipoContenido | "">("");
  const [soloPendientes, setSoloPendientes] = useState(true);
  const [page, setPage] = useState(1);
  const [items, setItems] = useState<ContenidoReportado[] | null>(null);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tipo, soloPendientes, page]);

  async function load() {
    const { data, error: e } = await supabase.rpc(
      "admin_list_contenido_reportado",
      {
        p_tipo: tipo === "" ? null : tipo,
        p_solo_pendientes: soloPendientes,
        p_limit: PAGE_SIZE,
        p_offset: (page - 1) * PAGE_SIZE,
      },
    );
    if (e) {
      setError(e.message);
      return;
    }
    const rows = (data as ContenidoReportado[]) ?? [];
    setError(null);
    setItems(rows);
    setTotal(rows[0]?.total_count ?? 0);
  }

  return (
    <section>
      <div className="mb-4 flex flex-wrap items-center gap-4">
        <label className="text-sm text-gray-700">
          Tipo{" "}
          <select
            aria-label="Tipo"
            value={tipo}
            onChange={(e) => {
              setTipo(e.target.value as TipoContenido | "");
              setPage(1);
            }}
            className="ml-1 rounded border border-gray-300 px-2 py-1 text-sm"
          >
            <option value="">Todos</option>
            {Object.entries(TIPO_CONTENIDO_LABELS).map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2 text-sm text-gray-700">
          <input
            type="checkbox"
            checked={soloPendientes}
            onChange={(e) => {
              setSoloPendientes(e.target.checked);
              setPage(1);
            }}
          />
          Solo con reportes pendientes
        </label>
      </div>

      {error && <p className="text-sm text-red-600">{error}</p>}
      {items === null && !error && (
        <p className="text-sm text-gray-500">Cargando…</p>
      )}
      {items?.length === 0 && !error && (
        <p className="text-sm text-gray-500">No hay contenido reportado.</p>
      )}

      <ul className="space-y-3">
        {items?.map((item) => (
          <ContenidoItem
            key={`${item.tipo}-${item.id_contenido}`}
            item={item}
            onChange={load}
          />
        ))}
      </ul>

      {items && items.length > 0 && (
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

function ContenidoItem({
  item,
  onChange,
}: {
  item: ContenidoReportado;
  onChange: () => Promise<void>;
}) {
  const [motivo, setMotivo] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [reports, setReports] = useState<Report[] | null>(null);
  // Estado local: ocultar o restaurar no recarga la lista, para que la
  // tarjeta (con su mensaje y su "Reintentar correo") no desaparezca del
  // filtro "solo pendientes" en el mismo instante.
  const [oculto, setOculto] = useState<{ en: string; motivo: string } | null>(
    item.oculto_en
      ? { en: item.oculto_en, motivo: item.motivo_ocultamiento ?? "" }
      : null,
  );
  // El ocultamiento cuyo correo no salió, para reintentarlo.
  const [correoPendiente, setCorreoPendiente] = useState<string | null>(null);
  const columna = COLUMNA_CONTENIDO[item.tipo];

  async function verReportes() {
    const { data } = await supabase
      .from("reports")
      .select("*")
      .eq(columna, item.id_contenido)
      .order("fecha_creacion", { ascending: false });
    setReports((data as Report[]) ?? []);
  }

  async function ocultar() {
    setBusy(true);
    setMessage(null);
    const { data: historialId, error } = await supabase.rpc(
      "ocultar_contenido",
      { p_tipo: item.tipo, p_id: item.id_contenido, p_motivo: motivo },
    );
    if (error) {
      setMessage(error.message);
      setBusy(false);
      return;
    }
    setOculto({ en: new Date().toISOString(), motivo });
    await enviarCorreo(historialId as string, "Contenido oculto");
    setMotivo("");
    setBusy(false);
  }

  async function enviarCorreo(historialId: string, prefijo: string) {
    const { data, error: e } = await supabase.functions.invoke(
      "send-moderacion-email",
      { body: { tipo: "contenido", id: historialId } },
    );
    const enviado = !e && Boolean(data?.sent);
    setCorreoPendiente(enviado ? null : historialId);
    setMessage(
      enviado
        ? `${prefijo} y autor notificado.`
        : `${prefijo}. El correo al autor no se envió.`,
    );
  }

  async function restaurar() {
    setBusy(true);
    setMessage(null);
    const { error } = await supabase.rpc("restaurar_contenido", {
      p_tipo: item.tipo,
      p_id: item.id_contenido,
    });
    if (!error) setOculto(null);
    setMessage(error ? error.message : "Contenido restaurado.");
    setBusy(false);
  }

  async function descartarReportes() {
    setBusy(true);
    await supabase
      .from("reports")
      .update({ status: "descartado" })
      .eq(columna, item.id_contenido)
      .eq("status", "pendiente");
    setBusy(false);
    await onChange();
  }

  return (
    <li className="rounded-lg border border-gray-200 bg-white p-4 text-sm shadow-sm">
      <div className="mb-1 flex items-center justify-between gap-2">
        <span className="rounded bg-gray-100 px-2 py-0.5 text-xs font-medium text-gray-700">
          {TIPO_CONTENIDO_LABELS[item.tipo]}
        </span>
        <span className="text-xs text-amber-600">
          {item.reportes_pendientes} pendiente(s) de {item.total_reportes}
        </span>
      </div>
      <Link
        to={`/negocio/${item.id_negocio}`}
        className="text-xs text-gray-500 hover:underline"
      >
        {item.negocio_nombre}
      </Link>
      {item.titulo && (
        <p className="mt-1 font-medium text-gray-900">{item.titulo}</p>
      )}
      {item.texto && (
        <p className="mt-1 whitespace-pre-line text-gray-700">{item.texto}</p>
      )}
      {item.autor_username && (
        <p className="mt-1 text-xs text-gray-500">
          Autor: {item.autor_username} ·{" "}
          <Link
            to={`/reportes/cuentas?q=${encodeURIComponent(item.autor_username)}`}
            className="hover:underline"
          >
            ver cuenta
          </Link>
        </p>
      )}

      {oculto ? (
        <div className="mt-3 rounded bg-red-50 p-2">
          <p className="text-xs font-medium text-red-700">
            Oculto el {new Date(oculto.en).toLocaleString("es-CO")}
          </p>
          <p className="text-xs text-gray-700">Motivo: {oculto.motivo}</p>
          <button
            onClick={restaurar}
            disabled={busy}
            className="mt-2 rounded bg-gray-800 px-3 py-1 text-xs font-medium text-white disabled:opacity-50"
          >
            Restaurar
          </button>
        </div>
      ) : (
        <div className="mt-3">
          <textarea
            value={motivo}
            onChange={(e) => setMotivo(e.target.value)}
            rows={2}
            className="mb-2 w-full rounded border border-gray-300 px-3 py-2 text-sm focus:border-accent focus:outline-none"
            placeholder="Motivo para ocultarlo (se le envía al autor)…"
          />
          <div className="flex flex-wrap gap-2">
            <button
              onClick={ocultar}
              disabled={busy || motivo.trim().length === 0}
              className="rounded bg-red-600 px-3 py-1 text-xs font-medium text-white disabled:opacity-50"
            >
              Ocultar
            </button>
            {item.reportes_pendientes > 0 && (
              <button
                onClick={descartarReportes}
                disabled={busy}
                className="rounded bg-gray-200 px-3 py-1 text-xs font-medium hover:bg-gray-300 disabled:opacity-50"
              >
                Descartar reportes
              </button>
            )}
          </div>
        </div>
      )}

      {message && <p className="mt-2 text-xs text-gray-600">{message}</p>}
      {correoPendiente && (
        <button
          onClick={() => enviarCorreo(correoPendiente, "Contenido oculto")}
          className="mt-1 rounded bg-gray-200 px-2 py-0.5 text-xs font-medium hover:bg-gray-300"
        >
          Reintentar correo
        </button>
      )}

      <div className="mt-3">
        {reports === null ? (
          <button
            onClick={verReportes}
            className="text-xs text-gray-500 hover:underline"
          >
            Ver reportes
          </button>
        ) : (
          <ul className="space-y-1 text-xs text-gray-600">
            {reports.map((r) => (
              <li key={r.id}>
                {new Date(r.fecha_creacion).toLocaleString("es-CO")} —{" "}
                {REPORT_REASON_LABELS[r.reason]} ({r.status})
                {r.comment ? `: ${r.comment}` : ""}
              </li>
            ))}
          </ul>
        )}
      </div>
    </li>
  );
}
