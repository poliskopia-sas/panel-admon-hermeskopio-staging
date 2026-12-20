import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import LoginPage from "../LoginPage";

const { supabase, navigateMock } = vi.hoisted(() => ({
  supabase: {
    auth: {
      getSession: vi.fn(),
      signInWithOAuth: vi.fn(),
      signOut: vi.fn(),
    },
    rpc: vi.fn(),
  },
  navigateMock: vi.fn(),
}));

vi.mock("../../supabaseClient", () => ({ supabase }));
vi.mock("react-router-dom", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react-router-dom")>();
  return { ...actual, useNavigate: () => navigateMock };
});

function renderPage() {
  return render(
    <MemoryRouter>
      <LoginPage />
    </MemoryRouter>,
  );
}

const sinSesion = { data: { session: null } };
const conSesion = { data: { session: { user: { id: "u1" } } } };

beforeEach(() => {
  vi.clearAllMocks();
  window.history.replaceState(null, "", "/");
});

describe("LoginPage", () => {
  it("sin sesión muestra solo «Entrar con Google», sin contraseña", async () => {
    supabase.auth.getSession.mockResolvedValue(sinSesion);
    const { container } = renderPage();

    expect(
      await screen.findByRole("button", { name: "Entrar con Google" }),
    ).toBeEnabled();
    expect(container.querySelector('input[type="password"]')).toBeNull();
    expect(supabase.rpc).not.toHaveBeenCalled();
  });

  it("el botón va a Google y vuelve a la raíz del panel", async () => {
    supabase.auth.getSession.mockResolvedValue(sinSesion);
    supabase.auth.signInWithOAuth.mockResolvedValue({ error: null });
    window.history.replaceState(null, "", "/panel-admon/");
    const user = userEvent.setup();
    renderPage();

    await user.click(
      await screen.findByRole("button", { name: "Entrar con Google" }),
    );

    expect(supabase.auth.signInWithOAuth).toHaveBeenCalledWith({
      provider: "google",
      options: { redirectTo: `${window.location.origin}/panel-admon/` },
    });
    expect(screen.getByRole("button", { name: "Ingresando…" })).toBeDisabled();
  });

  it("si Google falla al empezar, muestra el error y reactiva el botón", async () => {
    supabase.auth.getSession.mockResolvedValue(sinSesion);
    supabase.auth.signInWithOAuth.mockResolvedValue({
      error: { message: "boom" },
    });
    const user = userEvent.setup();
    renderPage();

    await user.click(
      await screen.findByRole("button", { name: "Entrar con Google" }),
    );

    expect(
      await screen.findByText("No se pudo entrar con Google."),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Entrar con Google" })).toBeEnabled();
  });

  it("muestra el error cuando Google vuelve con error_description", async () => {
    supabase.auth.getSession.mockResolvedValue(sinSesion);
    window.history.replaceState(null, "", "/?error_description=cancelado");
    renderPage();

    expect(
      await screen.findByText("No se pudo entrar con Google."),
    ).toBeInTheDocument();
  });

  it("con sesión de administrador entra a /reportes/negocios", async () => {
    supabase.auth.getSession.mockResolvedValue(conSesion);
    supabase.rpc.mockResolvedValue({ data: true, error: null });
    renderPage();

    await waitFor(() =>
      expect(navigateMock).toHaveBeenCalledWith("/reportes/negocios", {
        replace: true,
      }),
    );
    expect(supabase.rpc).toHaveBeenCalledWith("is_admin");
    expect(supabase.auth.signOut).not.toHaveBeenCalled();
  });

  it("con sesión que no es de administrador cierra sesión y avisa", async () => {
    supabase.auth.getSession.mockResolvedValue(conSesion);
    supabase.rpc.mockResolvedValue({ data: false, error: null });
    supabase.auth.signOut.mockResolvedValue({ error: null });
    renderPage();

    expect(
      await screen.findByText("Tu cuenta no tiene permiso de administrador."),
    ).toBeInTheDocument();
    expect(supabase.auth.signOut).toHaveBeenCalled();
    expect(navigateMock).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Entrar con Google" })).toBeEnabled();
  });
});
