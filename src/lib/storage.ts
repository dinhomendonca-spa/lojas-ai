export const STORAGE_BUCKET = "product-images";

export type CategoriaImagem =
  | "logo"
  | "banner"
  | "produtos";

const EXTENSOES_PERMITIDAS = new Set([
  "jpg",
  "jpeg",
  "png",
  "webp",
]);

export function gerarCaminhoImagem(
  lojaId: number | string | null | undefined,
  categoria: CategoriaImagem,
  extensao: string = "webp"
): string {
  const id = String(lojaId ?? "");

  if (!/^[1-9]\d*$/.test(id)) {
    throw new Error(
      "Identificador da loja inválido."
    );
  }

  const formato = extensao
    .trim()
    .toLowerCase()
    .replace(/^\./, "");

  if (!EXTENSOES_PERMITIDAS.has(formato)) {
    throw new Error(
      "Formato de imagem não permitido."
    );
  }

  const nomeArquivo =
    `${Date.now()}-${crypto.randomUUID()}.${formato}`;

  return `lojas/${id}/${categoria}/${nomeArquivo}`;
}
