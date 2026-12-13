import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import CuentasPage from "../CuentasPage";
import type { CuentaAdmin } from "../../lib/types";

const { supabase } = vi.hoisted(() => ({
  supabase: {
    rpc: vi.fn(),
    functions: { invoke: vi.fn() },
  },
}));

vi.mock("../../supabaseClient", () => ({ supabase }));

function cuenta(extra: Partial<CuentaAdmin> = {}): CuentaAdmin {
  return {
    id_persona: "p1",
    email_cuenta: "juan@example.com",
    username: "juan",
    nombre_completo: "Juan Pérez",
    fecha_creacion: "2026-06-01T00:00:00Z",
    suspendida: false,
    motivo_suspension: null,
    suspendida_en: null,
    email_suspension_enviado: null,
    id_suspension: null,
    total_count: 1,
    ...extra,
  };
}

function renderPage(path = "/reportes/cuentas") {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <CuentasPage />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("CuentasPage", () => {
  it("busca con el texto que trae la URL", async () => {
    supabase.rpc.mockResolvedValue({ data: [cuenta()], error: null });
    renderPage("/reportes/cuentas?q=juan");

    expect(await screen.findByText("juan@example.com")).toBeInTheDocument();
    await waitFor(() =>
      expect(supabase.rpc).toHaveBeenCalledWith("admin_buscar_cuentas", {
        p_texto: "juan",
        p_solo_suspendidas: false,
        p_limit: 10,
        p_offset: 0,
      }),
    );
  });

  it("suspender exige motivo y después pide el correo", async () => {
    supabase.rpc.mockImplementation((fn: string) =>
      Promise.resolve(
        fn === "suspender_cuenta"
          ? { data: "s1", error: null }
          : { data: [cuenta()], error: null },
      ),
    );
    supabase.functions.invoke.mockResolvedValue({ data: { sent: true }, error: null });
    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByRole("button", { name: "Suspender" }));
    const confirmar = screen.getByRole("button", { name: "Confirmar suspensión" });
    expect(confirmar).toBeDisabled();
    await user.type(
      screen.getByPlaceholderText("Motivo de la suspensión (se le envía a la persona)…"),
      "Comentarios falsos en ráfaga",
    );
    await user.click(confirmar);

    expect(supabase.rpc).toHaveBeenCalledWith("suspender_cuenta", {
      p_persona_id: "p1",
      p_motivo: "Comentarios falsos en ráfaga",
    });
    await waitFor(() =>
      expect(supabase.functions.invoke).toHaveBeenCalledWith("send-moderacion-email", {
        body: { tipo: "suspension", id: "s1" },
      }),
    );
  });

  it("una cuenta suspendida muestra el motivo, permite levantarla y reintentar el correo", async () => {
    supabase.rpc.mockImplementation((fn: string) =>
      Promise.resolve(
        fn === "levantar_suspension"
          ? { data: null, error: null }
          : {
              data: [
                cuenta({
                  suspendida: true,
                  motivo_suspension: "Spam",
                  suspendida_en: "2026-12-08T00:00:00Z",
                  email_suspension_enviado: false,
                  id_suspension: "s1",
                }),
              ],
              error: null,
            },
      ),
    );
    const user = userEvent.setup();
    renderPage();

    expect(await screen.findByText("Suspendida")).toBeInTheDocument();
    expect(screen.getByText(/Motivo: Spam/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reintentar" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Levantar suspensión" }));
    expect(supabase.rpc).toHaveBeenCalledWith("levantar_suspension", { p_persona_id: "p1" });
  });
});
