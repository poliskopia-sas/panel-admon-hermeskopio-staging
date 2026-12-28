import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { supabase } from "../supabaseClient";
import {
  ESTADO_REFERIDO_LABELS,
  mesActualColombia,
  pesos,
  porPagarHasta,
  type Referido,
  type Referidor,
} from "../lib/types";

// R68: el programa de referidos.
//
// Cada referidor aparece en la lista del formulario del negocio mientras esté
// activo. Se le paga por los negocios que lo escogieron dentro de las fechas
// de su contrato y hasta su tope; lo demás se ve aquí, pero no se paga. Un
// negocio eliminado o bloqueado cuenta igual. El corte se hace con el mes ya
// terminado: el botón solo registra el pago, la plata se envía por fuera.
const MENSAJES_ERROR: Record<string, string> = {
  RF001: "Ese referidor no existe.",
  RF003: "Las fechas se cruzan con otro contrato de esta persona.",
  RF004: "Este contrato ya tiene pagos: crea uno nuevo.",
  RF005: "Este negocio ya se pagó.",
  RF006: "La cantidad por pagar cambió. Revisa la lista de nuevo.",
  RF007: "Ya no existe. Recarga la página.",
  "22023": "Ese mes todavía no ha terminado.",
  "23505": "Ya hay un referidor con ese nombre.",
  "23514": "Revisa los datos: hay un valor que no se permite.",
  "42501": "Solo un administrador puede hacer este cambio.",
};

const BOTON =
  "rounded bg-accent px-3 py-1 text-xs text-white disabled:opacity-50";
const BOTON_SECUNDARIO =
  "rounded border border-gray-300 px-3 py-1 text-xs text-gray-700 disabled:opacity-50";
const CAMPO = "rounded border border-gray-300 px-2 py-1 text-xs";

/** "2027-03-15" → "15/03/2027". Es un día, no un instante: sin zona horaria. */
const dia = (d: string) => d.split("-").reverse().join("/");

export default function ReferidosPage() {
  const [referidores, setReferidores] = useState<Referidor[] | null>(null);
  const [detalle, setDetalle] = useState<Record<string, Referido[]>>({});
  const [error, setError] = useState<string | null>(null);
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [nombre, setNombre] = useState("");
  const [ocupado, setOcupado] = useState(false);

  const cargar = useCallback(async () => {
    const { data, error: e } = await supabase.rpc("admin_referidores");
    if (e) {
      setError(e.message);
      return;
    }
    setError(null);
    setReferidores((data as Referidor[]) ?? []);
  }, []);

  useEffect(() => {
    cargar();
  }, [cargar]);

  const cargarDetalle = useCallback(async (id: string) => {
    const { data, error: e } = await supabase.rpc("admin_referidos", {
      p_referidor: id,
    });
    if (e) {
      setMensaje(e.message);
      return;
    }
    setDetalle((d) => ({ ...d, [id]: (data as Referido[]) ?? [] }));
  }, []);

  /** Ejecuta un cambio y vuelve a leer todo. Devuelve si salió bien. */
  async function ejecutar(
    fn: string,
    params: Record<string, unknown>,
    exito: string,
  ): Promise<boolean> {
    setOcupado(true);
    setMensaje(null);
    const { error: e } = await supabase.rpc(fn, params);
    setMensaje(e ? (MENSAJES_ERROR[e.code ?? ""] ?? e.message) : exito);
    await Promise.all([cargar(), ...Object.keys(detalle).map(cargarDetalle)]);
    setOcupado(false);
    return !e;
  }

  async function agregar(ev: FormEvent) {
    ev.preventDefault();
    const ok = await ejecutar(
      "admin_guardar_referidor",
      { p_id: null, p_nombre: nombre, p_activo: true },
      "Referidor agregado. Ahora registra su contrato.",
    );
    if (ok) setNombre("");
  }

  return (
    <section className="space-y-6">
      {error && <p className="text-sm text-red-600">{error}</p>}
      {mensaje && (
        <p role="status" className="text-sm text-gray-700">
          {mensaje}
        </p>
      )}

      <form onSubmit={agregar} className="flex flex-wrap items-end gap-2">
        <label className="text-xs text-gray-600">
          Nuevo referidor (así lo verán los dueños)
          <input
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
            placeholder="L. López M."
            maxLength={60}
            className={`${CAMPO} mt-1 block w-56`}
          />
        </label>
        <button disabled={ocupado || nombre.trim().length < 2} className={BOTON}>
          Agregar
        </button>
      </form>

      {referidores === null && !error && (
        <p className="text-sm text-gray-500">Cargando…</p>
      )}
      {referidores?.length === 0 && (
        <p className="text-sm text-gray-500">
          Todavía no hay referidores. Mientras no haya uno activo, la app no
          muestra la pregunta.
        </p>
      )}

      <ul className="space-y-4">
        {referidores?.map((r) => (
          <li
            key={r.id}
            className="space-y-4 rounded-lg border border-gray-200 bg-white p-4 text-sm shadow-sm"
          >
            <div className="flex items-center justify-between">
              <span className="font-medium text-gray-900">
                {r.nombre}
                {!r.activo && (
                  <span className="ml-2 text-xs text-gray-500">
                    (no aparece en la app)
                  </span>
                )}
              </span>
              <button
                disabled={ocupado}
                onClick={() =>
                  ejecutar(
                    "admin_guardar_referidor",
                    { p_id: r.id, p_nombre: r.nombre, p_activo: !r.activo },
                    r.activo
                      ? "Listo: ya no aparece en la app."
                      : "Listo: vuelve a aparecer en la app.",
                  )
                }
                className={BOTON_SECUNDARIO}
              >
                {r.activo ? "Desactivar" : "Activar"}
              </button>
            </div>

            <Contratos referidor={r} ocupado={ocupado} ejecutar={ejecutar} />
            <Corte referidor={r} ocupado={ocupado} ejecutar={ejecutar} />

            {detalle[r.id] ? (
              <Detalle
                referidos={detalle[r.id]}
                referidores={referidores}
                idReferidor={r.id}
                ocupado={ocupado}
                ejecutar={ejecutar}
              />
            ) : (
              r.meses.length > 0 && (
                <button
                  onClick={() => cargarDetalle(r.id)}
                  className="text-xs text-accent hover:underline"
                >
                  Ver los negocios
                </button>
              )
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

type Ejecutar = (
  fn: string,
  params: Record<string, unknown>,
  exito: string,
) => Promise<boolean>;

function Contratos({
  referidor,
  ocupado,
  ejecutar,
}: {
  referidor: Referidor;
  ocupado: boolean;
  ejecutar: Ejecutar;
}) {
  const vacio = { id: null as string | null, desde: "", hasta: "", tope: "100", tarifa: "10000" };
  const [form, setForm] = useState<typeof vacio | null>(null);

  async function guardar(ev: FormEvent) {
    ev.preventDefault();
    if (!form) return;
    const ok = await ejecutar(
      "admin_guardar_contrato_referidor",
      {
        p_id: form.id,
        p_referidor: referidor.id,
        p_desde: form.desde,
        p_hasta: form.hasta,
        p_tope: Number(form.tope),
        p_tarifa: Number(form.tarifa),
      },
      "Contrato guardado.",
    );
    if (ok) setForm(null);
  }

  const campo = (
    clave: "desde" | "hasta" | "tope" | "tarifa",
    etiqueta: string,
    tipo: "date" | "number",
  ) => (
    <label className="text-xs text-gray-600">
      {etiqueta}
      <input
        type={tipo}
        required
        min={tipo === "number" ? (clave === "tope" ? 1 : 0) : undefined}
        value={form![clave]}
        onChange={(e) => setForm({ ...form!, [clave]: e.target.value })}
        className={`${CAMPO} mt-1 block w-32`}
      />
    </label>
  );

  return (
    <div className="space-y-2">
      <h3 className="text-xs font-semibold text-gray-900">Contratos</h3>
      {referidor.contratos.length === 0 && (
        <p className="text-xs text-gray-500">
          Sin contrato: los negocios que traiga se registran, pero no se pagan.
        </p>
      )}
      <ul className="space-y-1">
        {referidor.contratos.map((c) => (
          <li key={c.id} className="flex items-center gap-2 text-xs text-gray-700">
            <span>
              Del {dia(c.desde)} al {dia(c.hasta)}: {pesos(c.tarifa)} por negocio,
              hasta {c.tope}. Van {c.pagados + c.por_pagar}.
            </span>
            {c.pagados === 0 && (
              <button
                disabled={ocupado}
                onClick={() =>
                  setForm({
                    id: c.id,
                    desde: c.desde,
                    hasta: c.hasta,
                    tope: String(c.tope),
                    tarifa: String(c.tarifa),
                  })
                }
                className="text-accent hover:underline"
              >
                Editar
              </button>
            )}
          </li>
        ))}
      </ul>
      {form ? (
        <form onSubmit={guardar} className="flex flex-wrap items-end gap-2">
          {campo("desde", "Desde", "date")}
          {campo("hasta", "Hasta", "date")}
          {campo("tope", "Tope de negocios", "number")}
          {campo("tarifa", "Pesos por negocio", "number")}
          <button disabled={ocupado} className={BOTON}>
            Guardar contrato
          </button>
          <button type="button" onClick={() => setForm(null)} className={BOTON_SECUNDARIO}>
            Cancelar
          </button>
        </form>
      ) : (
        <button onClick={() => setForm(vacio)} className={BOTON_SECUNDARIO}>
          Agregar contrato
        </button>
      )}
    </div>
  );
}

function Corte({
  referidor,
  ocupado,
  ejecutar,
}: {
  referidor: Referidor;
  ocupado: boolean;
  ejecutar: Ejecutar;
}) {
  if (referidor.meses.length === 0) {
    return <p className="text-xs text-gray-500">Todavía no ha referido negocios.</p>;
  }
  const actual = mesActualColombia();
  // El último mes terminado con algo por pagar: su corte arrastra los anteriores.
  const corte = referidor.meses.find((m) => m.mes < actual && m.por_pagar > 0);
  const debe = corte && porPagarHasta(referidor.meses, corte.mes);

  return (
    <div className="space-y-2">
      <h3 className="text-xs font-semibold text-gray-900">Por mes</h3>
      <table className="w-full text-left text-xs text-gray-700">
        <thead className="text-gray-500">
          <tr>
            <th className="font-normal">Mes</th>
            <th className="font-normal">Referidos</th>
            <th className="font-normal">Por pagar</th>
            <th className="font-normal">Pagado</th>
            <th className="font-normal">No se pagan</th>
          </tr>
        </thead>
        <tbody>
          {referidor.meses.map((m) => (
            <tr key={m.mes}>
              <td>
                {m.mes}
                {m.mes === actual && " (en curso)"}
              </td>
              <td>{m.total}</td>
              <td>
                {m.por_pagar} ({pesos(m.valor_por_pagar)})
              </td>
              <td>
                {m.pagados} ({pesos(m.valor_pagado)})
              </td>
              <td>{m.sobre_tope + m.sin_contrato + m.descartados}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {corte && debe && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-gray-900">
            Se le debe hasta {corte.mes}: {pesos(debe.valor)} por {debe.negocios}{" "}
            {debe.negocios === 1 ? "negocio" : "negocios"}.
          </span>
          <button
            disabled={ocupado}
            onClick={() => {
              if (
                window.confirm(
                  `¿Ya le pagaste ${pesos(debe.valor)} a ${referidor.nombre}? Quedan marcados como pagados ${debe.negocios} y no se puede deshacer.`,
                )
              ) {
                ejecutar(
                  "admin_pagar_referidos",
                  {
                    p_referidor: referidor.id,
                    p_mes: `${corte.mes}-01`,
                    p_cantidad: debe.negocios,
                  },
                  `Pago registrado: ${pesos(debe.valor)}.`,
                );
              }
            }}
            className={BOTON}
          >
            Registrar pago
          </button>
        </div>
      )}
    </div>
  );
}

function Detalle({
  referidos,
  referidores,
  idReferidor,
  ocupado,
  ejecutar,
}: {
  referidos: Referido[];
  referidores: Referidor[];
  idReferidor: string;
  ocupado: boolean;
  ejecutar: Ejecutar;
}) {
  function descartar(r: Referido) {
    const motivo = window.prompt(
      "¿Por qué no cuenta? Por ejemplo: duplicado, no lo creó su dueño, datos falsos.",
    );
    if (!motivo?.trim()) return;
    ejecutar(
      "admin_descartar_referido",
      { p_id: r.id, p_motivo: motivo },
      "Listo: ese negocio ya no cuenta.",
    );
  }

  return (
    <div className="space-y-2">
      <h3 className="text-xs font-semibold text-gray-900">Negocios</h3>
      <ul className="space-y-2">
        {referidos.map((r) => (
          <li key={r.id} className="rounded border border-gray-200 p-2 text-xs text-gray-700">
            <div className="flex justify-between gap-2">
              {r.id_negocio ? (
                <Link to={`/negocio/${r.id_negocio}`} className="text-accent hover:underline">
                  {r.negocio}
                </Link>
              ) : (
                <span className="text-gray-500">Negocio eliminado</span>
              )}
              <span>{ESTADO_REFERIDO_LABELS[r.estado]}</span>
            </div>
            <div className="text-gray-500">
              {[dia(r.dia), r.ciudad, r.dueno_email, r.bloqueado && "bloqueado", r.motivo_descarte]
                .filter(Boolean)
                .join(" · ")}
            </div>
            {r.estado !== "pagado" && (
              <div className="mt-1 flex flex-wrap items-center gap-3">
                {r.estado === "descartado" ? (
                  <button
                    disabled={ocupado}
                    onClick={() =>
                      ejecutar(
                        "admin_descartar_referido",
                        { p_id: r.id, p_motivo: null },
                        "Listo: ese negocio vuelve a contar.",
                      )
                    }
                    className="text-accent hover:underline"
                  >
                    Volver a contar
                  </button>
                ) : (
                  <button
                    disabled={ocupado}
                    onClick={() => descartar(r)}
                    className="text-red-600 hover:underline"
                  >
                    No cuenta
                  </button>
                )}
                <label>
                  Corregir:{" "}
                  <select
                    aria-label={`Corregir el referidor de ${r.negocio ?? "un negocio eliminado"}`}
                    disabled={ocupado}
                    value={idReferidor}
                    onChange={(e) => {
                      const nuevo = e.target.value || null;
                      if (
                        window.confirm(
                          nuevo
                            ? "¿Pasar este negocio a esa persona?"
                            : "¿Borrar la elección? El dueño podrá escoger de nuevo.",
                        )
                      ) {
                        ejecutar(
                          "admin_corregir_referido",
                          { p_id: r.id, p_referidor: nuevo },
                          "Corregido.",
                        );
                      }
                    }}
                    className={CAMPO}
                  >
                    {referidores.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.nombre}
                      </option>
                    ))}
                    <option value="">Nadie</option>
                  </select>
                </label>
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
