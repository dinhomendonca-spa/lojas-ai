import { readFileSync } from "node:fs";
import ts from "typescript";

export async function carregarModulo(nome) {
  const cache = new Map();

  function compilar(arquivo) {
    if (cache.has(arquivo)) {
      return cache.get(arquivo);
    }

    let fonte = readFileSync(
      `src/lib/mercadopago/${arquivo}.ts`,
      "utf8"
    ).replace('import "server-only";', "");

    fonte = fonte.replace(
      /from\s+["']\.\/([a-zA-Z0-9_-]+)["']/g,
      (_, dependencia) => {
        return `from "${compilar(dependencia)}"`;
      }
    );

    const codigo = ts.transpileModule(fonte, {
      compilerOptions: {
        module: ts.ModuleKind.ESNext,
        target: ts.ScriptTarget.ES2022,
      },
    }).outputText;

    const url =
      `data:text/javascript;base64,${Buffer.from(codigo).toString("base64")}`;

    cache.set(arquivo, url);

    return url;
  }

  return import(compilar(nome));
}