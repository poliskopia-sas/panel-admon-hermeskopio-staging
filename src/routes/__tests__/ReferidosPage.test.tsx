import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import ReferidosPage from "../ReferidosPage";
import { mesActualColombia, pesos, porPagarHasta } from "../../lib/types";

const { supabase } = vi.hoisted(() => ({ supabase: { rpc: vi.fn() } }));
vi.mock("../../supabaseClient", () => ({ supabase }));

const mes = (m: string, por_pagar: number, pagados = 0) => ({
  mes: m,
  total: por_pagar + pagados,
  por_pagar,
  pagados,
  sobre_tope: 0,
  sin_contrato: 0,
  descartados: 0,
  valor_por_pagar: por_pagar * 10000,
  valor_pagado: pagados * 10000,
});

const luis = {
  id: "r1",
  nombre: "L. López M.",
  activo: true,
  contratos: [
    { id: "c1", desde: "2026-01-01", hasta: "2026-06-30", tope: 100, tarifa: 10000, pagados: 0, por_pagar: 7 },
  ],
  // El mes en curso va de primero y todavía no se paga.
  meses: [mes(mesActualColombia(), 2), mes("2026-02", 3), mes("2026-01", 2)],
};
const ana = { id: "r2", nombre: "A. Pérez R.", activo: false, contratos: [], meses: [] };

const negocio = {
  id: "x1",
  id_negocio: "b1",
  negocio: "Barbería Centro",
  bloqueado: false,
  ciudad: "Cartago",
  dia: "2026-02-10",
  estado: "por_pagar",
  motivo_descarte: null,
  tarifa: 10000,
  valor_pagado: null,
  pagado_en: null,
  dueno_email: "dueno@example.com",
};

let errorDe: Record<string, { code: string; message: string }> = {};

function montar(referidores: unknown[] = [luis, ana], referidos: unknown[] = [negocio]) {
  supabase.rpc.mockImplementation((fn: string) =>
    Promise.resolve(
      errorDe[fn]
        ? { data: null, error: errorDe[fn] }
        : {
            data:
              fn === "admin_referidores"
                ? referidores
                : fn === "admin_referidos"
                  ? referidos
                  : null,
            error: null,
          },
    ),
  );
  render(
    <MemoryRouter>
      <ReferidosPage />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  errorDe = {};
  vi.spyOn(window, "confirm").mockReturnValue(true);
});
afterEach(() => vi.restoreAllMocks());

describe("ReferidosPage", () => {
  it("cobra hasta el último mes terminado, sin el mes en curso", async () => {
    montar();
    const user = userEvent.setup();

    expect(
      await screen.findByText("Se le debe hasta 2026-02: $50.000 por 5 negocios."),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Registrar pago" }));

    expect(supabase.rpc).toHaveBeenCalledWith("admin_pagar_referidos", {
      p_referidor: "r1",
      p_mes: "2026-02-01",
      p_cantidad: 5,
    });
    expect(await screen.findByText("Pago registrado: $50.000.")).toBeInTheDocument();
  });

  it("sin confirmar, no registra el pago", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(false);
    montar();
    await userEvent
      .setup()
      .click(await screen.findByRole("button", { name: "Registrar pago" }));

    expect(supabase.rpc).not.toHaveBeenCalledWith("admin_pagar_referidos", expect.anything());
  });

  it("agrega un referidor", async () => {
    montar([]);
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText(/Nuevo referidor/), "J. Gil P.");
    await user.click(screen.getByRole("button", { name: "Agregar" }));

    expect(supabase.rpc).toHaveBeenCalledWith("admin_guardar_referidor", {
      p_id: null,
      p_nombre: "J. Gil P.",
      p_activo: true,
    });
  });

  it("activa y desactiva a un referidor", async () => {
    montar();
    const user = userEvent.setup();

    await user.click(await screen.findByRole("button", { name: "Desactivar" }));
    expect(supabase.rpc).toHaveBeenCalledWith("admin_guardar_referidor", {
      p_id: "r1",
      p_nombre: luis.nombre,
      p_activo: false,
    });
    expect(await screen.findByText("Listo: ya no aparece en la app.")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Activar" }));
    expect(supabase.rpc).toHaveBeenCalledWith("admin_guardar_referidor", {
      p_id: "r2",
      p_nombre: "A. Pérez R.",
      p_activo: true,
    });
  });

  it("explica por qué no se guarda un contrato con fechas cruzadas", async () => {
    errorDe.admin_guardar_contrato_referidor = { code: "RF003", message: "x" };
    montar([luis]);
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Agregar contrato" }));
    await user.type(screen.getByLabelText("Desde"), "2026-03-01");
    await user.type(screen.getByLabelText("Hasta"), "2026-08-31");
    await user.click(screen.getByRole("button", { name: "Guardar contrato" }));

    expect(supabase.rpc).toHaveBeenCalledWith("admin_guardar_contrato_referidor", {
      p_id: null,
      p_referidor: "r1",
      p_desde: "2026-03-01",
      p_hasta: "2026-08-31",
      p_tope: 100,
      p_tarifa: 10000,
    });
    expect(
      await screen.findByText("Las fechas se cruzan con otro contrato de esta persona."),
    ).toBeInTheDocument();
  });

  it("descarta un negocio con su motivo", async () => {
    vi.spyOn(window, "prompt").mockReturnValue("duplicado");
    montar();
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Ver los negocios" }));
    await user.click(await screen.findByRole("button", { name: "No cuenta" }));

    expect(supabase.rpc).toHaveBeenCalledWith("admin_descartar_referido", {
      p_id: "x1",
      p_motivo: "duplicado",
    });
  });

  it("pasa un negocio a otro referidor", async () => {
    montar();
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Ver los negocios" }));
    await user.selectOptions(
      await screen.findByLabelText("Corregir el referidor de Barbería Centro"),
      "r2",
    );

    await waitFor(() =>
      expect(supabase.rpc).toHaveBeenCalledWith("admin_corregir_referido", {
        p_id: "x1",
        p_referidor: "r2",
      }),
    );
  });

  it("un negocio eliminado sigue en la lista, y uno pagado no se toca", async () => {
    montar([luis], [
      { ...negocio, id_negocio: null, negocio: null, estado: "pagado", valor_pagado: 10000 },
    ]);
    await userEvent
      .setup()
      .click(await screen.findByRole("button", { name: "Ver los negocios" }));

    expect(await screen.findByText("Negocio eliminado")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "No cuenta" })).toBeNull();
  });
});

describe("cuentas del corte", () => {
  it("suma el mes y los anteriores", () => {
    expect(porPagarHasta([mes("2026-03", 9), mes("2026-02", 3), mes("2026-01", 2)], "2026-02")).toEqual({
      negocios: 5,
      valor: 50000,
    });
  });
  it("escribe los pesos con puntos", () => {
    expect([0, 10000, 1000000].map(pesos)).toEqual(["$0", "$10.000", "$1.000.000"]);
  });
  it("el mes cambia a la medianoche de Colombia", () => {
    expect(mesActualColombia(new Date("2027-03-01T04:59:00Z"))).toBe("2027-02");
    expect(mesActualColombia(new Date("2027-03-01T05:00:00Z"))).toBe("2027-03");
  });
});
