/** Cópia local da última novidade vista, por usuário (vale mesmo se a gravação no cadastro falhar). */
const PREFIXO = "radar:novidades-vistas:v1:";

export function lerMarcaNovidadesLocal(uid: string): string | null {
  try {
    return window.localStorage.getItem(`${PREFIXO}${uid}`) || null;
  } catch {
    return null;
  }
}

export function gravarMarcaNovidadesLocal(uid: string, id: string): void {
  try {
    window.localStorage.setItem(`${PREFIXO}${uid}`, id);
  } catch {
    /* Armazenamento bloqueado: fica só o cadastro. */
  }
}
