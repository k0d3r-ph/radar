import { TAMANHO_MAXIMO_TITULO_MATERIAL } from "../../services/materiaisChat";

/** Conteúdo do arquivo em base64, sem o prefixo `data:`. */
export function lerComoBase64(arquivo: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const leitor = new FileReader();
    leitor.onload = () => {
      const resultado = String(leitor.result ?? "");
      resolve(resultado.slice(resultado.indexOf(",") + 1));
    };
    leitor.onerror = () => reject(new Error("Não foi possível ler o arquivo escolhido. Tente de novo."));
    leitor.readAsDataURL(arquivo);
  });
}

/** Título a partir do nome do arquivo: sem extensão e sem a numeração do início ("12. "). */
export function tituloDoArquivo(nome: string): string {
  const semExtensao = nome.replace(/\.[^.]+$/, "");
  const limpo = semExtensao.replace(/^\s*\d+\s*[.)\-–]\s*/, "").replace(/[_\s]+/g, " ").trim();
  return (limpo || semExtensao || "Imagem").slice(0, TAMANHO_MAXIMO_TITULO_MATERIAL);
}
