import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import {
  consultarOrder,
  pesquisarOrders,
} from "./consulta";

import {
  validarOrderFinanceira,
  valorEmCentavos,
} from "./validacao";

import { selecionarOrder } from "./reconciliacao";

import {
  gerarReferenciaFinanceira,
} from "./referencia";

export type CobrancaPendente = {
  tentativa_id: string;
  pedido_id: number;
  loja_id: number;
  valor: number;
  estado: "processando" | "indefinido";
  order_id: string | null;
  referencia_externa: string;
  mercado_pago_user_id: string;
  live_mode: boolean;
  criado_em: string;
  atualizado_em: string;
  bloqueio_id: string;
  bloqueado_ate: string;
  numero_tentativa: number;
};

export type ResultadoReconciliacao = {
  tentativaId: string;
  pedidoId: number;
  estado:
    | "aprovado"
    | "recusado"
    | "indefinido"
    | "nao_encontrado"
    | "ambiguo"
    | "incompleto"
    | "erro";
  motivo?: string;
};

const UUID =
  /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;

function reservaValida(
  cobranca: CobrancaPendente
): boolean {

  const expiracao = Date.parse(
    cobranca.bloqueado_ate
  );

  return (
    typeof cobranca.bloqueio_id === "string" &&
    UUID.test(cobranca.bloqueio_id) &&
    Number.isFinite(expiracao) &&
    expiracao > Date.now() &&
    Number.isSafeInteger(cobranca.numero_tentativa) &&
    cobranca.numero_tentativa >= 1 &&
    cobranca.numero_tentativa <= 20
  );
}

export async function reconciliarCobranca(
  admin: SupabaseClient,
  cobranca: CobrancaPendente
): Promise<ResultadoReconciliacao> {

  const base = {
    tentativaId: cobranca.tentativa_id,
    pedidoId: cobranca.pedido_id,
  };

  async function encerrar(
    estado: ResultadoReconciliacao["estado"],
    motivo?: string
  ): Promise<ResultadoReconciliacao> {

    try {

      const { data, error } = await admin.rpc(
        "encerrar_reserva_reconciliacao",
        {
          p_tentativa_id: cobranca.tentativa_id,
          p_bloqueio_id: cobranca.bloqueio_id,
          p_resultado: estado,
        }
      );

      if (
        error ||
        data?.reservaEncerrada !== true
      ) {
        return {
          ...base,
          estado: "erro",
          motivo: "Falha no encerramento da reserva.",
        };
      }

      // Um webhook pode ter registrado um resultado
      // definitivo enquanto a consulta era realizada.

      if (
        data.estadoFinanceiro === "aprovado" ||
        data.estadoFinanceiro === "recusado"
      ) {
        return {
          ...base,
          estado: data.estadoFinanceiro,
        };
      }

      return {
        ...base,
        estado,
        ...(motivo ? { motivo } : {}),
      };

    } catch {

      return {
        ...base,
        estado: "erro",
        motivo: "Encerramento da reserva indisponivel.",
      };

    }
  }

  // Uma reserva invalida nunca deve iniciar
  // consultas externas ou alterar o pagamento.

  if (
    typeof cobranca.tentativa_id !== "string" ||
    !UUID.test(cobranca.tentativa_id) ||
    !reservaValida(cobranca)
  ) {
    return {
      ...base,
      estado: "erro",
      motivo: "Reserva financeira invalida ou expirada.",
    };
  }

  try {

    if (
      !Number.isSafeInteger(cobranca.pedido_id) ||
      cobranca.pedido_id <= 0 ||
      !Number.isSafeInteger(cobranca.loja_id) ||
      cobranca.loja_id <= 0
    ) {
      return encerrar(
        "erro",
        "Identificadores invalidos."
      );
    }

    const valor = valorEmCentavos(
      cobranca.valor
    );

    if (valor === null || valor <= 0) {
      return encerrar(
        "erro",
        "Valor invalido."
      );
    }

    if (
      gerarReferenciaFinanceira(cobranca.tentativa_id) !==
      cobranca.referencia_externa
    ) {
      return encerrar(
        "erro",
        "Referencia divergente."
      );
    }

    const { data: conta, error: erroConta } =
      await admin
        .from("mercado_pago_contas")
        .select(`
          access_token,
          mercado_pago_user_id,
          live_mode,
          expires_at
        `)
        .eq("loja_id", cobranca.loja_id)
        .maybeSingle();

    if (erroConta || !conta?.access_token) {
      return encerrar(
        "erro",
        "Conta financeira indisponivel."
      );
    }

    if (
      conta.mercado_pago_user_id !==
        cobranca.mercado_pago_user_id ||

      conta.live_mode !== cobranca.live_mode
    ) {
      return encerrar(
        "erro",
        "Contexto financeiro divergente."
      );
    }

    if (
      cobranca.live_mode &&
      process.env.MERCADO_PAGO_RECONCILIACAO_PRODUCAO !== "true"
    ) {
      return encerrar(
        "erro",
        "Reconciliacao de producao desabilitada."
      );
    }

    if (
      conta.expires_at &&
      (
        !Number.isFinite(
          Date.parse(conta.expires_at)
        ) ||
        Date.parse(conta.expires_at) <= Date.now()
      )
    ) {
      return encerrar(
        "erro",
        "Credencial financeira expirada."
      );
    }

    let orderId = cobranca.order_id;

    if (!orderId) {

      const criadoEm = Date.parse(
        cobranca.criado_em
      );

      const limite =
        29 * 24 * 60 * 60 * 1000;

      if (
        !Number.isFinite(criadoEm) ||
        criadoEm > Date.now() ||
        Date.now() - criadoEm > limite
      ) {
        return encerrar(
          "erro",
          "Intervalo de pesquisa indisponivel."
        );
      }

      if (!reservaValida(cobranca)) {
        return {
          ...base,
          estado: "erro",
          motivo: "Reserva financeira expirada.",
        };
      }

      const pesquisa = await pesquisarOrders(
        conta.access_token,
        cobranca.referencia_externa,
        cobranca.criado_em
      );

      const resultado = selecionarOrder(
        pesquisa,
        cobranca.referencia_externa
      );

      if (resultado.estado !== "encontrado") {
        return encerrar(resultado.estado);
      }

      orderId = resultado.orderId;
    }

    if (!reservaValida(cobranca)) {
      return {
        ...base,
        estado: "erro",
        motivo: "Reserva financeira expirada.",
      };
    }

    const dados = await consultarOrder(
      conta.access_token,
      orderId
    );

    const financeiro = validarOrderFinanceira(
      dados,
      cobranca.pedido_id,
      valor / 100,
      orderId,
      cobranca.referencia_externa
    );

    // O PostgreSQL realiza a verificacao definitiva
    // da propriedade e da expiracao da reserva.

    const {
      data: finalizacao,
      error: erroFinalizacao,
    } = await admin.rpc(
      "finalizar_reconciliacao_segura",
      {
        p_tentativa_id: cobranca.tentativa_id,
        p_bloqueio_id: cobranca.bloqueio_id,
        p_estado: financeiro.estado,
        p_order_id: financeiro.orderId,
        p_status: financeiro.status,
        p_status_detail: financeiro.statusDetail,
      }
    );

    if (
      erroFinalizacao ||
      finalizacao?.sucesso !== true
    ) {
      return encerrar(
        "erro",
        "Falha na finalizacao financeira."
      );
    }

    return {
      ...base,
      estado: financeiro.estado,
    };

  } catch {

    return encerrar(
      "erro",
      "Falha na consulta ou validacao financeira."
    );

  }
}

export async function executarReconciliacao(
  admin: SupabaseClient,
  limite = 10
): Promise<ResultadoReconciliacao[]> {

  if (
    !Number.isSafeInteger(limite) ||
    limite < 1 ||
    limite > 20
  ) {
    throw new Error(
      "Limite de processamento invalido."
    );
  }

  const { data, error } = await admin.rpc(
    "reservar_cobrancas_pendentes",
    {
      p_limite: limite,
    }
  );

  if (error || !Array.isArray(data)) {
    throw new Error(
      "Falha ao reservar cobrancas pendentes."
    );
  }

  const resultados: ResultadoReconciliacao[] = [];

  for (const registro of data) {

    const resultado = await reconciliarCobranca(
      admin,
      registro as CobrancaPendente
    );

    resultados.push(resultado);

  }

  return resultados;
}