import "server-only";
import { referenciaFinanceiraValida } from "./referencia";

export type ResultadoPesquisa =
  | {
      estado: "encontrado";
      orderId: string;
    }
  | {
      estado:
        | "nao_encontrado"
        | "ambiguo"
        | "incompleto";
    };

function objeto(
  valor: unknown
): valor is Record<string, unknown> {
  return (
    typeof valor === "object" &&
    valor !== null &&
    !Array.isArray(valor)
  );
}

export function selecionarOrder(
  resposta: unknown,
  referenciaExterna: string
): ResultadoPesquisa {

  if (
    !referenciaFinanceiraValida(
      referenciaExterna
    )
  ) {
    throw new Error("Referencia externa invalida.");
  }

  if (
    !objeto(resposta) ||
    !Array.isArray(resposta.data)
  ) {
    throw new Error("Resposta de pesquisa invalida.");
  }

  const registros = resposta.data;

  if (registros.length > 1) {
    return {
      estado: "ambiguo",
    };
  }

  if (!objeto(resposta.paging)) {
    return {
      estado: "incompleto",
    };
  }

  const total = resposta.paging.total;

  if (
    typeof total !== "number" ||
    !Number.isSafeInteger(total) ||
    total < 0
  ) {
    return {
      estado: "incompleto",
    };
  }

  if (total > 1) {
    return {
      estado: "ambiguo",
    };
  }

  if (total !== registros.length) {
    return {
      estado: "incompleto",
    };
  }

  if (total === 0) {
    return {
      estado: "nao_encontrado",
    };
  }

  const order = registros[0];

  if (!objeto(order)) {
    return {
      estado: "incompleto",
    };
  }

  if (
    order.external_reference !==
    referenciaExterna
  ) {
    return {
      estado: "ambiguo",
    };
  }

  if (
    typeof order.id !== "string" ||
    !/^[a-zA-Z0-9_-]{1,200}$/.test(order.id)
  ) {
    return {
      estado: "incompleto",
    };
  }

  return {
    estado: "encontrado",
    orderId: order.id,
  };
}