import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { supabase } from "../supabaseClient";
import {
  CAUSAL_GRAVE_LABELS,
  REPORT_REASON_LABELS,
  ultimoDiaDelPlazo,
  type AvisoBloqueo,
  type BloqueoHistorialRow,
  type Business,
  type CausalGrave,
  type Report,
} from "../lib/types";

// Códigos custom de block_negocio/unblock_negocio/avisar_negocio — ver
// supabase/migrations/20260813044925_block_unblock_negocio_rpcs.sql y
// 20261208120000_moderacion_y_retiro.sql.
const BL_ALREADY_BLOCKED = "BL001";
const BL_ALREADY_UNBLOCKED = "BL002";
const BL_SIN_AVISO = "BL005";
const AV_YA_ABIERTO = "AV001";

type EmailStatus = "idle" | "sending" | "sent" | "failed";

function EmailEstado({
  status,
  onRetry,
}: {
  status: EmailStatus;
  onRetry: () => void;
}) {
  if (status === "sending") {
    return <span className="text-gray-500">Enviando correo…</span>;
  }
  if (status === "sent") {
    return (
      <span className="text-green-700">Correo de notificación enviado.</span>
    );
  }
  if (status === "failed") {
    return (
      <div className="flex items-center gap-2">
        <span className="text-red-600">Correo no enviado.</span>
        <button
          onClick={onRetry}
          className="rounded bg-gray-200 px-2 py-1 text-xs font-medium hover:bg-gray-300"
        >
          Reintentar
        </button>
      </div>
    );
  }
  return null;
}

export default function BusinessDetailPage() {
  const { id } = useParams<{ id: string }>();
  const [business, setBusiness] = useState<Business | null>(null);
  const [reports, setReports] = useState<Report[]>([]);
  const [historial, setHistorial] = useState<BloqueoHistorialRow[]>([]);
  const [aviso, setAviso] = useState<AvisoBloqueo | null>(null);
  const [motivo, setMotivo] = useState("");
  const [causal, setCausal] = useState<CausalGrave | "">("");
  const [motivoAviso, setMotivoAviso] = useState("");
  const [busy, setBusy] = useState(false);
  const [emailStatus, setEmailStatus] = useState<EmailStatus>("idle");
  const [avisoEmail, setAvisoEmail] = useState<EmailStatus>("idle");
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    if (id) load(id);
  }, [id]);

  async function load(negocioId: string) {
    // "businesses: admin read" deja ver el negocio aunque esté bloqueado —
    // "businesses: public read" (no-admin) no lo dejaría. Los reportes de
    // su contenido (vacantes, comentarios, post) se revisan en "Contenido
    // reportado"; aquí solo los del negocio mismo.
    const [{ data: b }, { data: r }, { data: h }, { data: a }] =
      await Promise.all([
        supabase.from("businesses").select("*").eq("id", negocioId).single(),
        supabase
          .from("reports")
          .select("*")
          .eq("id_negocio", negocioId)
          .eq("tipo", "negocio")
          .order("fecha_creacion", { ascending: false }),
        supabase
          .from("bloqueo_historial")
          .select("*")
          .eq("id_negocio", negocioId)
          .order("fecha", { ascending: false }),
        supabase
          .from("avisos_bloqueo")
          .select("*")
          .eq("id_negocio", negocioId)
          .eq("estado", "abierto"),
      ]);
    setBusiness((b as Business) ?? null);
    setReports((r as Report[]) ?? []);
    setHistorial((h as BloqueoHistorialRow[]) ?? []);
    const abierto = ((a as AvisoBloqueo[]) ?? [])[0] ?? null;
    setAviso(abierto);
    if (abierto) setAvisoEmail(abierto.email_enviado ? "sent" : "failed");

    const latestBloqueo = ((h as BloqueoHistorialRow[]) ?? []).find(
      (row) => row.accion === "bloqueo",
    );
    if (latestBloqueo) {
      setEmailStatus(latestBloqueo.email_enviado ? "sent" : "failed");
    }
  }

  const avisoVencido =
    aviso !== null && new Date(aviso.vence_en).getTime() <= Date.now();
  const puedeBloquear =
    motivo.trim().length > 0 && (causal !== "" || avisoVencido);

  async function sendNotificationEmail(historialId: string) {
    if (!id) return;
    setEmailStatus("sending");
    const { data, error } = await supabase.functions.invoke(
      "send-bloqueo-email",
      { body: { negocio_id: id, historial_id: historialId } },
    );
    setEmailStatus(error || !data?.sent ? "failed" : "sent");
  }

  async function sendAvisoEmail(avisoId: string) {
    setAvisoEmail("sending");
    const { data, error } = await supabase.functions.invoke(
      "send-moderacion-email",
      { body: { tipo: "aviso", id: avisoId } },
    );
    setAvisoEmail(error || !data?.sent ? "failed" : "sent");
  }

  async function handleAvisar() {
    if (!id) return;
    setBusy(true);
    setMessage(null);
    const { data: avisoId, error } = await supabase.rpc("avisar_negocio", {
      p_negocio_id: id,
      p_motivo: motivoAviso,
    });
    if (error) {
      setMessage(
        error.code === AV_YA_ABIERTO
          ? "Este negocio ya tiene un aviso abierto."
          : error.message,
      );
      await load(id);
      setBusy(false);
      return;
    }
    setMotivoAviso("");
    await load(id);
    setBusy(false);
    if (avisoId) await sendAvisoEmail(avisoId as string);
  }

  async function handleCerrarAviso(resultado: "corregido" | "descartado") {
    if (!id || !aviso) return;
    setBusy(true);
    setMessage(null);
    const { error } = await supabase.rpc("cerrar_aviso", {
      p_aviso_id: aviso.id,
      p_resultado: resultado,
    });
    if (error) setMessage(error.message);
    await load(id);
    setBusy(false);
  }

  async function handleBlock() {
    if (!id) return;
    setBusy(true);
    setMessage(null);

    const { data: historialId, error } = await supabase.rpc("block_negocio", {
      p_negocio_id: id,
      p_motivo: motivo,
      p_causal_grave: causal === "" ? null : causal,
    });

    if (error) {
      if (error.code === BL_ALREADY_BLOCKED) {
        setMessage("Este negocio ya estaba bloqueado.");
        await load(id);
      } else if (error.code === BL_SIN_AVISO) {
        setMessage(
          "Sin una causal grave, primero hay que avisar al negocio y esperar que venza el plazo de 5 días hábiles.",
        );
      } else {
        setMessage(error.message);
      }
      setBusy(false);
      return;
    }

    setMotivo("");
    setCausal("");
    await load(id);
    setBusy(false);
    if (historialId) {
      await sendNotificationEmail(historialId as string);
    }
  }

  async function handleUnblock() {
    if (!id) return;
    setBusy(true);
    setMessage(null);

    const { error } = await supabase.rpc("unblock_negocio", {
      p_negocio_id: id,
    });

    if (error) {
      setMessage(
        error.code === BL_ALREADY_UNBLOCKED
          ? "Este negocio ya estaba desbloqueado."
          : error.message,
      );
    }
    await load(id);
    setBusy(false);
  }

  async function handleRetryEmail() {
    const latestBloqueo = historial.find((row) => row.accion === "bloqueo");
    if (latestBloqueo) {
      await sendNotificationEmail(latestBloqueo.id);
    }
  }

  async function handleDismissReport(reportId: string) {
    await supabase
      .from("reports")
      .update({ status: "descartado" })
      .eq("id", reportId);
    if (id) await load(id);
  }

  if (!business) {
    return <div className="p-6 text-sm text-gray-500">Cargando…</div>;
  }

  const textareaClass =
    "mb-3 w-full rounded border border-gray-300 px-3 py-2 text-sm focus:border-accent focus:outline-none";

  return (
    <div className="mx-auto max-w-2xl p-6">
      <Link
        to="/reportes/negocios"
        className="text-sm text-gray-500 hover:underline"
      >
        ← Volver a reportes
      </Link>

      <h1 className="mb-1 mt-3 text-xl font-semibold text-gray-900">
        {business.nombre}
      </h1>
      <p className="mb-6 text-sm text-gray-500">
        {business.ciudad ?? "—"} · {business.departamento ?? "—"}
      </p>

      {business.bloqueado ? (
        <section className="mb-6 rounded-lg border border-gray-200 bg-white p-4 shadow-sm">
          <p className="mb-1 text-sm font-medium text-red-700">
            Negocio bloqueado
          </p>
          <p className="mb-1 text-sm text-gray-700">
            Motivo: {business.motivo_bloqueo}
          </p>
          <p className="mb-4 text-xs text-gray-400">
            {business.bloqueado_en &&
              new Date(business.bloqueado_en).toLocaleString("es-CO")}
          </p>
          <div className="mb-4 text-sm">
            <EmailEstado status={emailStatus} onRetry={handleRetryEmail} />
          </div>
          <button
            onClick={handleUnblock}
            disabled={busy}
            className="rounded bg-gray-800 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
          >
            Desbloquear
          </button>
          {message && <p className="mt-3 text-sm text-gray-600">{message}</p>}
        </section>
      ) : (
        <>
          {/* R65: el aviso antes del bloqueo. */}
          <section className="mb-4 rounded-lg border border-gray-200 bg-white p-4 shadow-sm">
            <h2 className="mb-2 text-sm font-semibold text-gray-900">
              Aviso antes del bloqueo
            </h2>
            {aviso ? (
              <>
                <p className="mb-1 text-sm text-gray-700">
                  Motivo: {aviso.motivo}
                </p>
                <p className="mb-3 text-sm text-gray-700">
                  Plazo para corregir: hasta el{" "}
                  {ultimoDiaDelPlazo(aviso.vence_en)}{" "}
                  {avisoVencido ? (
                    <span className="font-medium text-red-700">(vencido)</span>
                  ) : (
                    <span className="text-gray-500">(en curso)</span>
                  )}
                </p>
                <div className="mb-3 text-sm">
                  <EmailEstado
                    status={avisoEmail}
                    onRetry={() => sendAvisoEmail(aviso.id)}
                  />
                </div>
                <div className="flex gap-2">
                  <button
                    onClick={() => handleCerrarAviso("corregido")}
                    disabled={busy}
                    className="rounded bg-green-700 px-3 py-1.5 text-sm font-medium text-white disabled:opacity-50"
                  >
                    Lo corrigió
                  </button>
                  <button
                    onClick={() => handleCerrarAviso("descartado")}
                    disabled={busy}
                    className="rounded bg-gray-200 px-3 py-1.5 text-sm font-medium hover:bg-gray-300 disabled:opacity-50"
                  >
                    Descartar aviso
                  </button>
                </div>
              </>
            ) : (
              <>
                <p className="mb-2 text-xs text-gray-500">
                  El dueño y sus gestores reciben un correo y una notificación
                  con el motivo, y tienen 5 días hábiles para corregirlo o
                  responder.
                </p>
                <textarea
                  value={motivoAviso}
                  onChange={(e) => setMotivoAviso(e.target.value)}
                  rows={3}
                  className={textareaClass}
                  placeholder="Qué incumple el negocio y qué debe corregir…"
                />
                <button
                  onClick={handleAvisar}
                  disabled={busy || motivoAviso.trim().length === 0}
                  className="rounded bg-amber-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
                >
                  Enviar aviso
                </button>
              </>
            )}
          </section>

          <section className="mb-6 rounded-lg border border-gray-200 bg-white p-4 shadow-sm">
            <label className="mb-1 block text-sm font-medium text-gray-700">
              Motivo del bloqueo
            </label>
            <textarea
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
              rows={3}
              className={textareaClass}
              placeholder="Describe por qué se bloquea este negocio…"
            />
            <label
              htmlFor="causal"
              className="mb-1 block text-sm font-medium text-gray-700"
            >
              Causal grave
            </label>
            <select
              id="causal"
              value={causal}
              onChange={(e) => setCausal(e.target.value as CausalGrave | "")}
              className="mb-2 w-full rounded border border-gray-300 px-3 py-2 text-sm"
            >
              <option value="">Ninguna: requiere un aviso vencido</option>
              {Object.entries(CAUSAL_GRAVE_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
            <p className="mb-3 text-xs text-gray-500">
              Solo una causal grave permite bloquear sin avisar antes. Sin
              ella, el bloqueo exige un aviso cuyo plazo ya venció.
            </p>
            <button
              onClick={handleBlock}
              disabled={busy || !puedeBloquear}
              className="rounded bg-red-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
            >
              Bloquear negocio
            </button>
            {message && <p className="mt-3 text-sm text-gray-600">{message}</p>}
          </section>
        </>
      )}

      <h2 className="mb-2 text-sm font-semibold text-gray-900">
        Reportes ({reports.length})
      </h2>
      <ul className="mb-6 space-y-2">
        {reports.map((r) => (
          <li
            key={r.id}
            className="rounded border border-gray-200 bg-white p-3 text-sm"
          >
            <div className="flex items-center justify-between">
              <span className="font-medium">
                {REPORT_REASON_LABELS[r.reason]}
              </span>
              <span
                className={
                  r.status === "pendiente"
                    ? "text-xs text-amber-600"
                    : "text-xs text-gray-400"
                }
              >
                {r.status}
              </span>
            </div>
            {r.comment && <p className="mt-1 text-gray-600">{r.comment}</p>}
            <div className="mt-2 flex items-center justify-between">
              <span className="text-xs text-gray-400">
                {new Date(r.fecha_creacion).toLocaleString("es-CO")}
              </span>
              {r.status === "pendiente" && (
                <button
                  onClick={() => handleDismissReport(r.id)}
                  className="text-xs text-gray-500 hover:underline"
                >
                  Descartar
                </button>
              )}
            </div>
          </li>
        ))}
      </ul>

      {historial.length > 0 && (
        <>
          <h2 className="mb-2 text-sm font-semibold text-gray-900">
            Historial de moderación
          </h2>
          <ul className="space-y-1 text-xs text-gray-500">
            {historial.map((h) => (
              <li key={h.id}>
                {new Date(h.fecha).toLocaleString("es-CO")} — {h.accion}
                {h.causal_grave
                  ? ` (${CAUSAL_GRAVE_LABELS[h.causal_grave]})`
                  : h.id_aviso
                    ? " (tras aviso vencido)"
                    : ""}
                {h.motivo ? `: ${h.motivo}` : ""}
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
