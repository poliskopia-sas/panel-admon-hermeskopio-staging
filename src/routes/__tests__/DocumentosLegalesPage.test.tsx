import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import DocumentosLegalesPage from "../DocumentosLegalesPage";
import { chainable } from "../../test/chainable";

const { supabase } = vi.hoisted(() => ({
  supabase: { from: vi.fn(), rpc: vi.fn() },
}));

vi.mock("../../supabaseClient", () => ({ supabase }));

const fila = (documento: string, version: number) => ({
  documento,
  version,
  publicada_en: "2027-02-01T12:00:00Z",
});

beforeEach(() => {
  vi.clearAllMocks();
  supabase.from.mockReturnValue(
    chainable({
      data: [
        fila("terminos", 1),
        fila("terminos", 0),
        fila("privacidad", 0),
        fila("autorizacion", 0),
      ],
      error: null,
    }),
  );
  supabase.rpc.mockResolvedValue({ data: null, error: null });
});

afterEach(() => vi.restoreAllMocks());

describe("DocumentosLegalesPage", () => {
  it("muestra la versión vigente de cada documento", async () => {
    render(<DocumentosLegalesPage />);
    expect(
      await screen.findByText("Versión 1, vigente desde el 01/02/2027"),
    ).toBeInTheDocument();
    expect(screen.getAllByText("Borrador (versión 0)")).toHaveLength(2);
  });

  it("publica la versión siguiente de ese documento tras confirmar", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    render(<DocumentosLegalesPage />);
    await userEvent.click(
      await screen.findByRole("button", { name: "Publicar versión 2" }),
    );
    expect(supabase.rpc).toHaveBeenCalledWith("publicar_version_legal", {
      p_documento: "terminos",
      p_version: 2,
    });
    expect(await screen.findByRole("status")).toHaveTextContent(
      "la versión 2 de «Términos y condiciones» está vigente",
    );
  });

  it("sin confirmar no publica nada", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(false);
    render(<DocumentosLegalesPage />);
    await userEvent.click(
      await screen.findByRole("button", { name: "Publicar versión 2" }),
    );
    expect(supabase.rpc).not.toHaveBeenCalled();
  });

  it("explica el rechazo del servidor", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    supabase.rpc.mockResolvedValue({ data: null, error: { code: "LV002" } });
    render(<DocumentosLegalesPage />);
    await userEvent.click(
      await screen.findByRole("button", { name: "Publicar versión 2" }),
    );
    expect(await screen.findByRole("status")).toHaveTextContent(
      "Alguien ya publicó esa versión",
    );
  });
});
