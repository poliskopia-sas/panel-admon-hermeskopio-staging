import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import ContenidoReportadoPage from "../ContenidoReportadoPage";
import { chainable } from "../../test/chainable";
import type { ContenidoReportado } from "../../lib/types";

const { supabase } = vi.hoisted(() => ({
  supabase: {
    from: vi.fn(),
    rpc: vi.fn(),
    functions: { invoke: vi.fn() },
  },
}));

vi.mock("../../supabaseClient", () => ({ supabase }));

function fila(extra: Partial<ContenidoReportado> = {}): ContenidoReportado {
  return {
    tipo: "comentario",
    id_contenido: "c1",
    id_negocio: "b1",
    negocio_nombre: "Panadería",
    titulo: "1 de 5 estrellas",
    texto: "Lo positivo: nada",
    imagen: null,
    id_autor: "p1",
    autor_username: "juan",
    oculto_en: null,
    motivo_ocultamiento: null,
    total_reportes: 2,
    reportes_pendientes: 2,
    ultimo_reporte: "2026-12-08T00:00:00Z",
    total_count: 1,
    ...extra,
  };
}

function renderPage() {
  return render(
    <MemoryRouter>
      <ContenidoReportadoPage />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("ContenidoReportadoPage", () => {
  it("lista el contenido reportado con su texto y su autor", async () => {
    supabase.rpc.mockResolvedValue({ data: [fila()], error: null });
    renderPage();

    expect(await screen.findByText("Lo positivo: nada")).toBeInTheDocument();
    expect(screen.getAllByText("Comentario")).toHaveLength(2); // filtro y etiqueta
    expect(screen.getByText(/Autor: juan/)).toBeInTheDocument();
    expect(supabase.rpc).toHaveBeenCalledWith("admin_list_contenido_reportado", {
      p_tipo: null,
      p_solo_pendientes: true,
      p_limit: 10,
      p_offset: 0,
    });
  });

  it("filtrar por tipo vuelve a pedir la lista", async () => {
    supabase.rpc.mockResolvedValue({ data: [], error: null });
    const user = userEvent.setup();
    renderPage();
    await screen.findByText("No hay contenido reportado.");
    await user.selectOptions(screen.getByLabelText("Tipo"), "vacante");

    await waitFor(() =>
      expect(supabase.rpc).toHaveBeenLastCalledWith(
        "admin_list_contenido_reportado",
        expect.objectContaining({ p_tipo: "vacante" }),
      ),
    );
  });

  it("ocultar exige motivo, llama a ocultar_contenido y pide el correo", async () => {
    supabase.rpc.mockImplementation((fn: string) =>
      Promise.resolve(
        fn === "ocultar_contenido"
          ? { data: "h1", error: null }
          : { data: [fila()], error: null },
      ),
    );
    supabase.functions.invoke.mockResolvedValue({ data: { sent: true }, error: null });
    const user = userEvent.setup();
    renderPage();

    const ocultar = await screen.findByRole("button", { name: "Ocultar" });
    expect(ocultar).toBeDisabled();
    await user.type(
      screen.getByPlaceholderText("Motivo para ocultarlo (se le envía al autor)…"),
      "Insulta al dueño",
    );
    await user.click(ocultar);

    expect(supabase.rpc).toHaveBeenCalledWith("ocultar_contenido", {
      p_tipo: "comentario",
      p_id: "c1",
      p_motivo: "Insulta al dueño",
    });
    await waitFor(() =>
      expect(supabase.functions.invoke).toHaveBeenCalledWith("send-moderacion-email", {
        body: { tipo: "contenido", id: "h1" },
      }),
    );
    expect(await screen.findByText("Contenido oculto y autor notificado.")).toBeInTheDocument();
    expect(screen.getByText("Motivo: Insulta al dueño")).toBeInTheDocument();
  });

  it("si el correo falla ofrece reintentarlo", async () => {
    supabase.rpc.mockImplementation((fn: string) =>
      Promise.resolve(
        fn === "ocultar_contenido"
          ? { data: "h1", error: null }
          : { data: [fila()], error: null },
      ),
    );
    supabase.functions.invoke.mockResolvedValue({ data: null, error: { message: "x" } });
    const user = userEvent.setup();
    renderPage();
    await user.type(
      await screen.findByPlaceholderText("Motivo para ocultarlo (se le envía al autor)…"),
      "x",
    );
    await user.click(screen.getByRole("button", { name: "Ocultar" }));

    expect(await screen.findByRole("button", { name: "Reintentar correo" })).toBeInTheDocument();
  });

  it("un contenido oculto se puede restaurar", async () => {
    supabase.rpc.mockImplementation((fn: string) =>
      Promise.resolve(
        fn === "restaurar_contenido"
          ? { data: "h2", error: null }
          : {
              data: [fila({ oculto_en: "2026-12-08T00:00:00Z", motivo_ocultamiento: "m" })],
              error: null,
            },
      ),
    );
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole("button", { name: "Restaurar" }));

    expect(supabase.rpc).toHaveBeenCalledWith("restaurar_contenido", {
      p_tipo: "comentario",
      p_id: "c1",
    });
    expect(await screen.findByText("Contenido restaurado.")).toBeInTheDocument();
  });

  it("descartar marca como descartados los reportes pendientes de ese contenido", async () => {
    supabase.rpc.mockResolvedValue({ data: [fila({ tipo: "post", id_contenido: "p9" })], error: null });
    const reports = chainable({ data: null, error: null });
    supabase.from.mockReturnValue(reports);
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole("button", { name: "Descartar reportes" }));

    expect(reports.update).toHaveBeenCalledWith({ status: "descartado" });
    expect(reports.eq).toHaveBeenCalledWith("id_post_publicitario", "p9");
    expect(reports.eq).toHaveBeenCalledWith("status", "pendiente");
  });
});
