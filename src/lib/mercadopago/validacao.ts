import "server-only";
import { validarReferenciaFinanceira } from "./referencia";

export type EstadoFinanceiro =
  | "aprovado"
  | "recusado"
  | "indefinido";

function objeto(
  valor: unknown
): valor is Record<string, unknown> {
  return (
    typeof valor === "object" &&
    valor !== null &&
    !Array.isArray(valor)
  );
}

export function valorEmCentavos(
  valor: unknown
): number | null {
  if (
    typeof valor !== "string" &&
    typeof valor !== "number"
  ) {
    return null;
  }

  const texto = String(valor).trim();

  if (!/^\d{1,12}(\.\d{1,2})?$/.test(texto)) {
    return null;
  }

  const [inteiro, decimal = ""] = texto.split(".");

  const centavos =
    Number(inteiro) * 100 +
    Number(decimal.padEnd(2, "0"));

  return Number.isSafeInteger(centavos)
    ? centavos
    : null;
}

export function validarOrderFinanceira(
  dados: unknown,
  pedidoId: number,
  valorEsperado: number,
  orderIdEsperado?: string,
  referenciaEsperada = `pedido-${pedidoId}`
) {
  if (!objeto(dados)) {
    throw new Error("Resposta financeira invalida.");
  }

  if (
    !Number.isSafeInteger(pedidoId) ||
    pedidoId <= 0
  ) {
    throw new Error("Pedido invalido.");
  }

  const orderId =
    typeof dados.id === "string"
      ? dados.id.trim()
      : "";

  if (!orderId) {
    throw new Error("Order sem identificacao.");
  }

  if (
    orderIdEsperado &&
    orderId !== orderIdEsperado
  ) {
    throw new Error("Identificador financeiro divergente.");
  }

  if (
    !validarReferenciaFinanceira(
      dados.external_reference,
      referenciaEsperada
    )
  ) {
    throw new Error("Referencia externa divergente.");
  }

  const esperado =
    valorEmCentavos(valorEsperado);

  const total =
    valorEmCentavos(dados.total_amount);

  if (
    esperado === null ||
    esperado <= 0 ||
    total !== esperado
  ) {
    throw new Error("Valor financeiro divergente.");
  }

  if (
    dados.currency_id != null &&
    dados.currency_id !== "BRL"
  ) {
    throw new Error("Moeda financeira invalida.");
  }

  const transacoes = dados.transactions;

  if (
    !objeto(transacoes) ||
    !Array.isArray(transacoes.payments) ||
    transacoes.payments.length !== 1
  ) {
    throw new Error("Transacoes financeiras invalidas.");
  }

  const pagamento = transacoes.payments[0];

  if (!objeto(pagamento)) {
    throw new Error("Pagamento invalido.");
  }

  if (
    valorEmCentavos(pagamento.amount) !== esperado
  ) {
    throw new Error("Valor da transacao divergente.");
  }

  const status =
    typeof pagamento.status === "string"
      ? pagamento.status
      : null;

  const statusDetail =
    typeof pagamento.status_detail === "string"
      ? pagamento.status_detail
      : null;

  let estado: EstadoFinanceiro = "indefinido";

  if (
    dados.status === "processed" &&
    status === "processed" &&
    statusDetail === "accredited"
  ) {
    const totalPago =
      valorEmCentavos(dados.total_paid_amount);

    const pagamentoEfetivo =
      valorEmCentavos(pagamento.paid_amount);

    if (
      totalPago !== esperado ||
      pagamentoEfetivo !== esperado
    ) {
      throw new Error("Valor efetivamente pago divergente.");
    }

    estado = "aprovado";
  } else if (
    (
      dados.status === "failed" ||
      dados.status === "cancelled"
    ) &&
    (
      status === "failed" ||
      status === "cancelled"
    )
  ) {
    estado = "recusado";
  }

  return {
    orderId,
    pedidoId,
    valor: esperado / 100,
    estado,
    status,
    statusDetail,
  };
}