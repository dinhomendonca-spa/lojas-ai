import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

import {
  validarOrderFinanceira,
  valorEmCentavos,
} from "@/lib/mercadopago/validacao";

import {
  gerarReferenciaFinanceira,
} from "@/lib/mercadopago/referencia";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UUID =
  /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;

function responder(
  dados: Record<string, unknown>,
  status = 200
) {
  return NextResponse.json(dados, {
    status,
    headers: {
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

function objeto(
  valor: unknown
): valor is Record<string, unknown> {
  return (
    typeof valor === "object" &&
    valor !== null &&
    !Array.isArray(valor)
  );
}

function texto(
  valor: unknown,
  maximo: number
): string {
  if (typeof valor !== "string") {
    return "";
  }

  const resultado = valor.trim();

  if (resultado.length > maximo) {
    throw new Error("Campo excede o limite permitido.");
  }

  return resultado;
}

function inteiro(
  valor: unknown
): valor is number {
  return (
    typeof valor === "number" &&
    Number.isSafeInteger(valor) &&
    valor > 0
  );
}

export async function POST(request: NextRequest) {

  // Bloqueio temporario ate a conclusao dos testes.

  if (
    process.env.MERCADO_PAGO_CARTAO_HABILITADO !== "true"
  ) {
    return responder({
      success: false,
      error: "Pagamento por cartao temporariamente indisponivel.",
    }, 503);
  }

  try {

    const tamanho = Number(
      request.headers.get("content-length") ?? 0
    );

    if (tamanho > 65536) {
      return responder({
        error: "Requisicao muito grande.",
      }, 413);
    }

    const bruto = await request.text();

    if (
      Buffer.byteLength(bruto, "utf8") > 65536
    ) {
      return responder({
        error: "Requisicao muito grande.",
      }, 413);
    }

    let body: unknown;

    try {
      body = JSON.parse(bruto);
    } catch {
      return responder({
        error: "JSON invalido.",
      }, 400);
    }

    if (!objeto(body)) {
      return responder({
        error: "Requisicao invalida.",
      }, 400);
    }

    if (!inteiro(body.loja_id)) {
      return responder({
        error: "Loja invalida.",
      }, 400);
    }

    const lojaId = body.loja_id;

    if (
      typeof body.chave_idempotencia !== "string" ||
      !UUID.test(body.chave_idempotencia)
    ) {
      return responder({
        error: "Chave de idempotencia invalida.",
      }, 400);
    }

    const chave = body.chave_idempotencia.toLowerCase();

    if (
      !Array.isArray(body.itens) ||
      body.itens.length < 1 ||
      body.itens.length > 100
    ) {
      return responder({
        error: "Carrinho invalido.",
      }, 400);
    }

    const itens: {
      id: number;
      quantidade: number;
    }[] = [];

    const ids = new Set<number>();

    for (const item of body.itens) {

      if (
        !objeto(item) ||
        !inteiro(item.id) ||
        !inteiro(item.quantidade) ||
        item.quantidade > 999 ||
        ids.has(item.id)
      ) {
        return responder({
          error: "Itens do carrinho invalidos.",
        }, 400);
      }

      ids.add(item.id);

      itens.push({
        id: item.id,
        quantidade: item.quantidade,
      });
    }

    itens.sort((a, b) => a.id - b.id);

    const nome = texto(body.cliente_nome, 150);

    const telefone = texto(
      body.cliente_telefone,
      30
    ).replace(/\D/g, "");

    if (
      nome.length < 2 ||
      !/^\d{10,11}$/.test(telefone)
    ) {
      return responder({
        error: "Dados do cliente invalidos.",
      }, 400);
    }

    const entrega = body.tipo_entrega;

    if (
      entrega !== "entrega" &&
      entrega !== "retirada"
    ) {
      return responder({
        error: "Tipo de entrega invalido.",
      }, 400);
    }

    const rua = entrega === "entrega"
      ? texto(body.rua, 250)
      : "";

    const numero = entrega === "entrega"
      ? texto(body.numero, 30)
      : "";

    const bairro = entrega === "entrega"
      ? texto(body.bairro, 150)
      : "";

    const complemento = entrega === "entrega"
      ? texto(body.complemento, 250)
      : "";

    if (
      entrega === "entrega" &&
      (!rua || !numero || !bairro)
    ) {
      return responder({
        error: "Endereco incompleto.",
      }, 400);
    }

    const token = texto(body.token, 2048);

    const metodo = texto(
      body.payment_method_id,
      50
    );

    const tipo = texto(
      body.payment_type_id,
      30
    );

    const parcelas = body.installments;

    if (
      !token ||
      !/^[a-zA-Z0-9_-]+$/.test(metodo) ||
      !["credit_card", "debit_card"].includes(tipo) ||
      !inteiro(parcelas) ||
      parcelas > 24 ||
      (tipo === "debit_card" && parcelas !== 1)
    ) {
      return responder({
        error: "Dados do cartao invalidos.",
      }, 400);
    }

    if (!objeto(body.payer)) {
      return responder({
        error: "Dados do pagador invalidos.",
      }, 400);
    }

    const email = texto(body.payer.email, 254);

    if (
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    ) {
      return responder({
        error: "E-mail invalido.",
      }, 400);
    }

    const identificacao = objeto(
      body.payer.identification
    )
      ? body.payer.identification
      : null;

    const documentoTipo = identificacao
      ? texto(identificacao.type, 10)
      : "";

    const documentoNumero = identificacao
      ? texto(
          identificacao.number,
          30
        ).replace(/\D/g, "")
      : "";

    if (
      (documentoTipo || documentoNumero) &&
      !(
        (documentoTipo === "CPF" &&
          /^\d{11}$/.test(documentoNumero)) ||
        (documentoTipo === "CNPJ" &&
          /^\d{14}$/.test(documentoNumero))
      )
    ) {
      return responder({
        error: "Documento invalido.",
      }, 400);
    }

    const valorEsperado = valorEmCentavos(
      body.total_esperado
    );

    if (
      valorEsperado === null ||
      valorEsperado <= 0
    ) {
      return responder({
        error: "Valor esperado invalido.",
      }, 400);
    }

    const supabaseUrl =
      process.env.NEXT_PUBLIC_SUPABASE_URL;

    const serviceRoleKey =
      process.env.SUPABASE_SERVICE_ROLE_KEY;

    if (!supabaseUrl || !serviceRoleKey) {
      return responder({
        error: "Servico indisponivel.",
      }, 503);
    }

    const admin = createClient(
      supabaseUrl,
      serviceRoleKey,
      {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
        },
      }
    );

    // Verificar disponibilidade da conta financeira.

    const { data: conta, error: erroConta } =
      await admin
        .from("mercado_pago_contas")
        .select(`
          access_token,
          mercado_pago_user_id,
          live_mode,
          expires_at
        `)
        .eq("loja_id", lojaId)
        .maybeSingle();

    if (
      erroConta ||
      !conta?.access_token ||
      !conta.mercado_pago_user_id
    ) {
      return responder({
        error: "Conta financeira indisponivel.",
      }, 503);
    }

    // Nao permitir cobrancas reais por padrao.

    if (
      conta.live_mode !== false &&
      process.env.MERCADO_PAGO_CARTAO_PRODUCAO !== "true"
    ) {
      return responder({
        error: "Pagamento de producao desabilitado.",
      }, 503);
    }

    if (
      conta.expires_at &&
      (
        !Number.isFinite(Date.parse(conta.expires_at)) ||
        Date.parse(conta.expires_at) <= Date.now()
      )
    ) {
      return responder({
        error: "Credencial financeira expirada.",
      }, 503);
    }

    // Criacao transacional e idempotente do pedido.

    const {
      data: pedido,
      error: erroPedido,
    } = await admin.rpc(
      "criar_pedido_pagamento",
      {
        p_loja_id: lojaId,
        p_chave_idempotencia: chave,
        p_itens: itens,
        p_cliente_nome: nome,
        p_cliente_telefone: telefone,
        p_tipo_entrega: entrega,
        p_rua: rua,
        p_numero: numero,
        p_bairro: bairro,
        p_complemento: complemento,
        p_forma_pagamento: "cartao",
      }
    );

    if (erroPedido || !objeto(pedido)) {
      const conflito = erroPedido?.message?.includes(
        "Chave reutilizada"
      );

      return responder({
        error: conflito
          ? "Solicitacao anterior possui dados diferentes."
          : "Nao foi possivel registrar o pedido.",
      }, conflito ? 409 : 422);
    }

    const pedidoId = pedido.pedidoId;
    const tokenPublico = pedido.tokenPublico;

    if (
      !inteiro(pedidoId) ||
      typeof tokenPublico !== "string" ||
      !UUID.test(tokenPublico)
    ) {
      throw new Error("Resposta do pedido invalida.");
    }

    const base = {
      pedidoId,
      tokenPublico,
      total: pedido.total,
    };

    const valorOficial = valorEmCentavos(
      pedido.total
    );

    if (
      valorOficial === null ||
      valorOficial <= 0 ||
      valorOficial !== valorEsperado
    ) {
      return responder({
        ...base,
        success: false,
        error: "O valor do pedido foi alterado. Nenhuma cobranca iniciada.",
      }, 409);
    }

    // Adquirir permissao exclusiva para iniciar a cobranca.

    const {
      data: tentativa,
      error: erroTentativa,
    } = await admin.rpc(
      "iniciar_cobranca_segura",
      {
        p_pedido_id: pedidoId,
      }
    );

    if (
      erroTentativa ||
      !objeto(tentativa)
    ) {
      return responder({
        ...base,
        success: false,
        estado: "indefinido",
        error: "Nao foi possivel confirmar a situacao financeira.",
      }, 503);
    }

    // Repeticoes nunca iniciam outra cobranca.

    if (tentativa.autorizado !== true) {

      const aprovado =
        tentativa.estado === "aprovado";

      const recusado =
        tentativa.estado === "recusado";

      return responder({
        ...base,
        success: aprovado,
        estado: tentativa.estado,
        orderId: tentativa.orderId ?? null,
        status: tentativa.status ?? null,
        statusDetail: tentativa.statusDetail ?? null,
      }, aprovado ? 200 : recusado ? 422 : 202);
    }

    const tentativaId = tentativa.tentativaId;
    const chaveFinanceira = tentativa.chaveIdempotencia;

    if (
      typeof tentativaId !== "string" ||
      !UUID.test(tentativaId) ||
      typeof chaveFinanceira !== "string" ||
      !UUID.test(chaveFinanceira) ||
      valorEmCentavos(tentativa.valor) !== valorOficial
    ) {
      throw new Error("Tentativa financeira invalida.");
    }

    // Vincular conta e referencia financeira.

    const {
      data: contexto,
      error: erroContexto,
    } = await admin.rpc(
      "vincular_contexto_cobranca",
      {
        p_tentativa_id: tentativaId,
      }
    );

    const referencia =
      gerarReferenciaFinanceira(tentativaId);

    if (
      erroContexto ||
      !objeto(contexto) ||
      contexto.mercadoPagoUserId !==
        conta.mercado_pago_user_id ||
      contexto.liveMode !== conta.live_mode ||
      contexto.referenciaExterna !== referencia ||
      valorEmCentavos(contexto.valor) !== valorOficial
    ) {
      return responder({
        ...base,
        success: false,
        estado: "indefinido",
        error: "Contexto financeiro indisponivel.",
      }, 503);
    }

    const valor = (valorOficial / 100).toFixed(2);

    const payload = {
      type: "online",
      processing_mode: "automatic",
      total_amount: valor,
      external_reference: referencia,

      payer: {
        email,

        ...(documentoTipo && documentoNumero
          ? {
              identification: {
                type: documentoTipo,
                number: documentoNumero,
              },
            }
          : {}),
      },

      transactions: {
        payments: [{
          amount: valor,

          payment_method: {
            id: metodo,
            type: tipo,
            token,
            installments: parcelas,
          },
        }],
      },
    };

    const marcarIndefinido = async () => {

      await admin.rpc(
        "finalizar_cobranca_segura",
        {
          p_tentativa_id: tentativaId,
          p_estado: "indefinido",
          p_order_id: null,
          p_status: null,
          p_status_detail: null,
        }
      );
    };

    // Unica tentativa de comunicacao com o provedor.

    try {

      const resposta = await fetch(
        "https://api.mercadopago.com/v1/orders",
        {
          method: "POST",

          headers: {
            Authorization: `Bearer ${conta.access_token}`,
            "Content-Type": "application/json",
            "X-Idempotency-Key": chaveFinanceira,
            Accept: "application/json",
          },

          body: JSON.stringify(payload),
          cache: "no-store",
          redirect: "error",
          signal: AbortSignal.timeout(15000),
        }
      );

      if (!resposta.ok) {

        await marcarIndefinido();

        return responder({
          ...base,
          success: false,
          estado: "indefinido",
          error: "Pagamento em verificacao. Nao pague novamente.",
        }, 202);
      }

      const dados: unknown = await resposta.json();

      const financeiro = validarOrderFinanceira(
        dados,
        pedidoId,
        valorOficial / 100,
        undefined,
        referencia
      );

      const {
        error: erroFinalizacao,
      } = await admin.rpc(
        "finalizar_cobranca_segura",
        {
          p_tentativa_id: tentativaId,
          p_estado: financeiro.estado,
          p_order_id: financeiro.orderId,
          p_status: financeiro.status,
          p_status_detail: financeiro.statusDetail,
        }
      );

      if (erroFinalizacao) {
        return responder({
          ...base,
          success: false,
          estado: "indefinido",
          error: "Pagamento em verificacao. Nao pague novamente.",
        }, 202);
      }

      const aprovado =
        financeiro.estado === "aprovado";

      const recusado =
        financeiro.estado === "recusado";

      return responder({
        ...base,
        success: aprovado,
        estado: financeiro.estado,
        orderId: financeiro.orderId,
        status: financeiro.status,
        statusDetail: financeiro.statusDetail,
      }, aprovado ? 200 : recusado ? 422 : 202);

    } catch {

      try {
        await marcarIndefinido();
      } catch {
        // A tentativa permanece disponivel para reconciliacao.
      }

      return responder({
        ...base,
        success: false,
        estado: "indefinido",
        error: "Pagamento em verificacao. Nao pague novamente.",
      }, 202);
    }

  } catch {

    return responder({
      success: false,
      error: "Nao foi possivel concluir a solicitacao.",
    }, 500);
  }
}