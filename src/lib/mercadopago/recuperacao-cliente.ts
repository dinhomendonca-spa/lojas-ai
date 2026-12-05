export type EstadoPagamentoRecuperado =
  | "sem_tentativa"
  | "pendente"
  | "processando"
  | "indefinido"
  | "aprovado"
  | "recusado";

export type PagamentoRecuperado = {
  pedidoId: number;
  tokenPublico: string;
  total: number;
  estado: EstadoPagamentoRecuperado;
  statusPedido: string;
  pagoEm: string | null;
  criadoEm: string;
};

export type ResultadoRecuperacao =
  | {
      estado: "encontrado";
      pagamento: PagamentoRecuperado;
    }
  | {
      estado:
        | "nao_encontrado"
        | "indisponivel"
        | "invalido";
    };

const UUID =
  /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;

const ESTADOS = new Set<string>([
  "sem_tentativa",
  "pendente",
  "processando",
  "indefinido",
  "aprovado",
  "recusado",
]);

function objeto(
  valor: unknown
): valor is Record<string, unknown> {
  return (
    typeof valor === "object" &&
    valor !== null &&
    !Array.isArray(valor)
  );
}

function dataValida(
  valor: unknown
): valor is string {
  return (
    typeof valor === "string" &&
    Number.isFinite(Date.parse(valor))
  );
}

export async function recuperarPagamento(
  lojaId: number,
  chave: string
): Promise<ResultadoRecuperacao> {

  if (
    !Number.isSafeInteger(lojaId) ||
    lojaId <= 0 ||
    typeof chave !== "string" ||
    !UUID.test(chave)
  ) {
    return {
      estado: "invalido",
    };
  }

  try {

    const resposta = await fetch(
      "/api/mercadopago/recuperar",
      {
        method: "POST",

        headers: {
          "Content-Type": "application/json",
        },

        body: JSON.stringify({
          loja_id: lojaId,
          chave_idempotencia: chave.toLowerCase(),
        }),

        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(10000),
      }
    );

    if (resposta.status === 404) {
      return {
        estado: "nao_encontrado",
      };
    }

    if (!resposta.ok) {
      return {
        estado: "indisponivel",
      };
    }

    const dados: unknown =
      await resposta.json();

    if (
      !objeto(dados) ||
      dados.sucesso !== true ||
      !objeto(dados.pagamento)
    ) {
      return {
        estado: "invalido",
      };
    }

    const pagamento = dados.pagamento;

    if (
      typeof pagamento.pedidoId !== "number" ||
      !Number.isSafeInteger(pagamento.pedidoId) ||
      pagamento.pedidoId <= 0 ||

      typeof pagamento.tokenPublico !== "string" ||
      !UUID.test(pagamento.tokenPublico) ||

      typeof pagamento.total !== "number" ||
      !Number.isFinite(pagamento.total) ||
      pagamento.total <= 0 ||

      typeof pagamento.estado !== "string" ||
      !ESTADOS.has(pagamento.estado) ||

      typeof pagamento.statusPedido !== "string" ||
      !pagamento.statusPedido ||

      !dataValida(pagamento.criadoEm) ||

      (
        pagamento.pagoEm !== null &&
        !dataValida(pagamento.pagoEm)
      )
    ) {
      return {
        estado: "invalido",
      };
    }

    // Uma aprovacao sem data de pagamento
    // nao deve liberar o fluxo financeiro.

    if (
      pagamento.estado === "aprovado" &&
      pagamento.pagoEm === null
    ) {
      return {
        estado: "invalido",
      };
    }

    if (
      pagamento.estado === "recusado" &&
      pagamento.pagoEm !== null
    ) {
      return {
        estado: "invalido",
      };
    }

    return {
      estado: "encontrado",

      pagamento: {
        pedidoId: pagamento.pedidoId,
        tokenPublico: pagamento.tokenPublico,
        total: pagamento.total,

        estado:
          pagamento.estado as EstadoPagamentoRecuperado,

        statusPedido:
          pagamento.statusPedido,

        pagoEm:
          pagamento.pagoEm as string | null,

        criadoEm:
          pagamento.criadoEm,
      },
    };

  } catch {

    return {
      estado: "indisponivel",
    };

  }
}

export function gerarLinkAcompanhamento(
  pagamento: PagamentoRecuperado
): string {

  if (
    !Number.isSafeInteger(pagamento.pedidoId) ||
    pagamento.pedidoId <= 0 ||
    !UUID.test(pagamento.tokenPublico)
  ) {
    throw new Error(
      "Dados de acompanhamento invalidos."
    );
  }

  return `/pedido/${pagamento.pedidoId}#token=${encodeURIComponent(pagamento.tokenPublico)}`;
}

export function permiteNovaTentativa(
  pagamento: PagamentoRecuperado
): boolean {

  return (
    pagamento.estado === "recusado" &&
    pagamento.pagoEm === null &&
    pagamento.statusPedido === "pagamento_recusado"
  );
}