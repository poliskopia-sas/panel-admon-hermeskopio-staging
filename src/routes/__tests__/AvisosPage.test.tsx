import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import AvisosPage from "../AvisosPage";
import { chainable } from "../../test/chainable";

const { supabase } = vi.hoisted(() => ({
  supabase: { from: vi.fn() },
}));

vi.mock("../../supabaseClient", () => ({ supabase }));

beforeEach(() => {
  vi.clearAllMocks();
});

describe("AvisosPage", () => {
  it("lista los avisos abiertos y marca los vencidos", async () => {
    const builder = chainable({
      data: [
        {
          id: "a1",
          id_negocio: "b1",
          motivo: "Vacante discriminatoria",
          creado_en: "2026-01-01T00:00:00Z",
          vence_en: "2026-01-09T05:00:00Z",
          estado: "abierto",
          cerrado_en: null,
          email_enviado: false,
          businesses: { nombre: "Panadería" },
        },
        {
          id: "a2",
          id_negocio: "b2",
          motivo: "Post engañoso",
          creado_en: "2026-01-01T00:00:00Z",
          vence_en: "2099-01-09T05:00:00Z",
          estado: "abierto",
          cerrado_en: null,
          email_enviado: true,
          businesses: { nombre: "Ferretería" },
        },
      ],
      error: null,
    });
    supabase.from.mockReturnValue(builder);
    render(
      <MemoryRouter>
        <AvisosPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText("Panadería")).toBeInTheDocument();
    expect(screen.getByText("Vencido 08/01/2026")).toBeInTheDocument();
    expect(screen.getByText("Hasta el 08/01/2099")).toBeInTheDocument();
    expect(screen.getAllByText("Correo no enviado.")).toHaveLength(1);
    expect(builder.eq).toHaveBeenCalledWith("estado", "abierto");
  });
});
