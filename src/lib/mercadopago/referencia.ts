import "server-only";

export function referenciaFinanceiraValida(
  referencia: unknown
): referencia is string {

  if (typeof referencia !== "string") {
    return false;
  }

  const referenciaLegada =
    /^pedido-[1-9]\d{0,17}$/;

  const referenciaNova =
    /^lojas-ai-[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;

  return (
    referenciaLegada.test(referencia) ||
    referenciaNova.test(referencia)
  );
}

export function gerarReferenciaFinanceira(
  tentativaId: string
): string {

  const referencia = `lojas-ai-${tentativaId}`;

  if (
    !referenciaFinanceiraValida(referencia)
  ) {
    throw new Error(
      "Identificador da tentativa invalido."
    );
  }

  return referencia;
}

export function validarReferenciaFinanceira(
  recebida: unknown,
  esperada: string
): boolean {

  return (
    referenciaFinanceiraValida(esperada) &&
    referenciaFinanceiraValida(recebida) &&
    recebida === esperada
  );
}