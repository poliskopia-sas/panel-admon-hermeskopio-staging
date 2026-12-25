import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import FuncionesPremiumPage from "../FuncionesPremiumPage";
import { chainable } from "../../test/chainable";
import { inicioDelDiaColombia, primerDiaProgramable } from "../../lib/types";

const { supabase } = vi.hoisted(() => ({
  supabase: {
    from: vi.fn(),
    rpc: vi.fn(),
    functions: { invoke: vi.fn() },
  },
}));

vi.mock("../../supabaseClient", () => ({ supabase }));

const funciones = [
  {
    funcion: "mas_delegados",
    premium_desde: "2026-01-01T00:00:00Z",
    actualizado_en: "2026-01-01T00:00:00Z",
    actualizado_por: null,
  },
  {
    funcion: "publicar_post",
    premium_desde: null,
    actualizado_en: "2026-01-01T00:00:00Z",
    actualizado_por: null,
  },
];

function montar(rpc: (fn: string) => unknown) {
  supabase.from.mockReturnValue(chainable({ data: funciones, error: null }));
  supabase.rpc.mockImplementation(rpc);
  render(<FuncionesPremiumPage />);
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("FuncionesPremiumPage", () => {
  it("muestra cuál función es gratis y cuál exige premium", async () => {
    montar(() => Promise.resolve({ data: [], error: null }));

    expect(await screen.findByText("Publicar posts")).toBeInTheDocument();
    expect(screen.getByText("Gratis")).toBeInTheDocument();
    expect(screen.getByText(/Premium desde el/)).toBeInTheDocument();
  });

  it("programa el cambio para la medianoche del día escogido en Colombia", async () => {
    montar(() => Promise.resolve({ data: [], error: null }));
    const user = userEvent.setup();

    const input = await screen.findByLabelText("Fecha para publicar_post");
    const dia = primerDiaProgramable();
    await user.type(input, dia);
    const botones = screen.getAllByRole("button", { name: "Programar" });
    await user.click(botones[1]);

    await waitFor(() =>
      expect(supabase.rpc).toHaveBeenCalledWith("programar_funcion_premium", {
        p_funcion: "publicar_post",
        p_desde: inicioDelDiaColombia(dia),
      }),
    );
  });

  it("explica el rechazo por tener menos de 30 días", async () => {
    montar((fn: string) =>
      Promise.resolve(
        fn === "programar_funcion_premium"
          ? { data: null, error: { code: "FP002", message: "x" } }
          : { data: [], error: null },
      ),
    );
    const user = userEvent.setup();

    const input = await screen.findByLabelText("Fecha para publicar_post");
    await user.type(input, primerDiaProgramable());
    await user.click(screen.getAllByRole("button", { name: "Programar" })[1]);

    expect(
      await screen.findByText("El cambio necesita al menos 30 días de aviso."),
    ).toBeInTheDocument();
  });

  it("sin términos nuevos publicados hoy, dice dónde publicarlos", async () => {
    montar((fn: string) =>
      Promise.resolve(
        fn === "programar_funcion_premium"
          ? { data: null, error: { code: "FP003", message: "x" } }
          : { data: [], error: null },
      ),
    );
    const user = userEvent.setup();

    const input = await screen.findByLabelText("Fecha para publicar_post");
    await user.type(input, primerDiaProgramable());
    await user.click(screen.getAllByRole("button", { name: "Programar" })[1]);

    expect(
      await screen.findByText(/Primero publica hoy, en «Documentos legales»/),
    ).toBeInTheDocument();
  });

  it("con un cambio programado, envía el aviso", async () => {
    funciones[1].premium_desde = "2099-03-15T05:00:00Z";
    montar(() => Promise.resolve({ data: [], error: null }));
    supabase.functions.invoke.mockResolvedValue({
      data: { id_aviso: "a1", destinatarios: 3, enviados: 3, fallidos: 0 },
      error: null,
    });
    const user = userEvent.setup();

    expect(
      await screen.findByText("Pasa a premium el 15/03/2099"),
    ).toBeInTheDocument();
    await user.click(
      screen.getByRole("button", { name: "Enviar aviso por correo" }),
    );

    expect(supabase.functions.invoke).toHaveBeenCalledWith(
      "send-aviso-condiciones",
      { body: { funcion: "publicar_post" } },
    );
    expect(
      await screen.findByText(/3 correos enviados, 0 fallidos/),
    ).toBeInTheDocument();
    funciones[1].premium_desde = null;
  });
});
