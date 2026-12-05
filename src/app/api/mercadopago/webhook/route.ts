import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

import {
  validarAssinaturaWebhook,
} from "@/lib/mercadopago/assinatura";

import {
  validarOrderFinanceira,
  valorEmCentavos,
} from "@/lib/mercadopago/validacao";

import {
  consultarOrder,
} from "@/lib/mercadopago/consulta";

import {
  gerarReferenciaFinanceira,
} from "@/lib/mercadopago/referencia";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function objeto(
  valor: unknown
): valor is Record<string, unknown> {
  return (
    typeof valor === "object" &&
    valor !== null &&
    !Array.isArray(valor)
  );
}

function resposta(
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

export async function POST(request: NextRequest) {

  try {

    const secret =
      process.env.MERCADO_PAGO_WEBHOOK_SECRET;

    const supabaseUrl =
      process.env.NEXT_PUBLIC_SUPABASE_URL;

    const serviceRoleKey =
      process.env.SUPABASE_SERVICE_ROLE_KEY;

    if (!secret || !supabaseUrl || !serviceRoleKey) {
      return resposta({
        error: "Webhook nao configurado.",
      }, 500);
    }

    const identificadores =
      request.nextUrl.searchParams.getAll("data.id");

    if (identificadores.length !== 1) {
      return resposta({
        error: "Identificador invalido.",
      }, 400);
    }

    const orderId = identificadores[0];

    const assinaturaValida =
      validarAssinaturaWebhook({
        xSignature:
          request.headers.get("x-signature"),

        xRequestId:
          request.headers.get("x-request-id"),

        dataId: orderId,

        secret,
      });

    if (!assinaturaValida || !orderId) {
      return resposta({
        error: "Assinatura invalida.",
      }, 401);
    }

    const tamanho = Number(
      request.headers.get("content-length") ?? 0
    );

    if (tamanho > 65536) {
      return resposta({
        error: "Notificacao muito grande.",
      }, 413);
    }

    const texto = await request.text();

    if (Buffer.byteLength(texto, "utf8") > 65536) {
      return resposta({
        error: "Notificacao muito grande.",
      }, 413);
    }

    let body: unknown;

    try {
      body = JSON.parse(texto);
    } catch {
      return resposta({
        error: "Notificacao invalida.",
      }, 400);
    }

    if (!objeto(body)) {
      return resposta({
        error: "Notificacao invalida.",
      }, 400);
    }

    if (body.type !== "order") {
      return resposta({
        received: true,
        ignored: true,
      });
    }

    if (
      !objeto(body.data) ||
      typeof body.data.id !== "string" ||
      body.data.id.toLowerCase() !==
        orderId.toLowerCase()
    ) {
      return resposta({
        error: "Identificador divergente.",
      }, 400);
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

    // Localizar a tentativa pelo identificador financeiro.

    const { data: tentativa, error: erroTentativa } =
      await admin
        .from("tentativas_pagamento")
        .select(`
          id,
          pedido_id,
          estado,
          valor,
          mercado_pago_order_id,
          mercado_pago_user_id,
          live_mode,
          referencia_externa
        `)
        .eq("mercado_pago_order_id", orderId)
        .maybeSingle();

    if (erroTentativa) {
      return resposta({
        error: "Falha na consulta financeira.",
      }, 503);
    }

    // Orders ainda nao vinculadas devem ser
    // recuperadas pela rotina de reconciliacao.

    if (!tentativa) {
      return resposta({
        error: "Order ainda nao vinculada.",
      }, 503);
    }

    if (
      !tentativa.mercado_pago_user_id ||
      typeof tentativa.live_mode !== "boolean" ||
      !tentativa.referencia_externa
    ) {
      return resposta({
        error: "Contexto financeiro incompleto.",
      }, 409);
    }

    const referenciaEsperada =
      gerarReferenciaFinanceira(tentativa.id);

    if (
      tentativa.referencia_externa !==
      referenciaEsperada
    ) {
      return resposta({
        error: "Referencia financeira divergente.",
      }, 409);
    }

    const { data: pedido, error: erroPedido } =
      await admin
        .from("pedidos")
        .select(`
          id,
          loja_id,
          total,
          status,
          forma_pagamento,
          pago_em,
          mercado_pago_order_id
        `)
        .eq("id", tentativa.pedido_id)
        .maybeSingle();

    if (erroPedido || !pedido) {
      return resposta({
        error: "Pedido indisponivel.",
      }, 503);
    }

    if (
      pedido.forma_pagamento !== "cartao" ||
      (
        pedido.mercado_pago_order_id &&
        pedido.mercado_pago_order_id !== orderId
      )
    ) {
      return resposta({
        error: "Pedido financeiro divergente.",
      }, 409);
    }

    const valorPedido =
      valorEmCentavos(pedido.total);

    const valorTentativa =
      valorEmCentavos(tentativa.valor);

    if (
      valorPedido === null ||
      valorPedido <= 0 ||
      valorPedido !== valorTentativa
    ) {
      return resposta({
        error: "Valor financeiro divergente.",
      }, 409);
    }

    // Recuperar somente a conta da loja vinculada.

    const { data: conta, error: erroConta } =
      await admin
        .from("mercado_pago_contas")
        .select(`
          access_token,
          mercado_pago_user_id,
          live_mode,
          expires_at
        `)
        .eq("loja_id", pedido.loja_id)
        .maybeSingle();

    if (erroConta || !conta?.access_token) {
      return resposta({
        error: "Conta financeira indisponivel.",
      }, 503);
    }

    if (
      conta.mercado_pago_user_id !==
        tentativa.mercado_pago_user_id ||

      conta.live_mode !== tentativa.live_mode
    ) {
      return resposta({
        error: "Contexto financeiro divergente.",
      }, 409);
    }

    if (
      tentativa.live_mode &&
      process.env.MERCADO_PAGO_WEBHOOK_PRODUCAO !== "true"
    ) {
      return resposta({
        error: "Webhook de producao desabilitado.",
      }, 503);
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
      return resposta({
        error: "Credencial financeira expirada.",
      }, 503);
    }

    // Consultar diretamente o provedor financeiro.
    // Nao confiar no status recebido no webhook.

    let dados: unknown;

    try {

      dados = await consultarOrder(
        conta.access_token,
        orderId
      );

    } catch {

      return resposta({
        error: "Consulta financeira indisponivel.",
      }, 503);

    }

    let financeiro;

    try {

      financeiro = validarOrderFinanceira(
        dados,
        Number(pedido.id),
        valorPedido / 100,
        orderId,
        referenciaEsperada
      );

    } catch {

      return resposta({
        error: "Validacao financeira falhou.",
      }, 409);

    }

    // Preservar resultados financeiros definitivos.

    if (
      tentativa.estado === "aprovado" ||
      tentativa.estado === "recusado"
    ) {

      if (
        tentativa.estado !== financeiro.estado ||
        tentativa.mercado_pago_order_id !==
          financeiro.orderId
      ) {
        return resposta({
          error: "Reconciliacao manual necessaria.",
        }, 409);
      }

      return resposta({
        received: true,
        reutilizado: true,
      });
    }

    // Somente a funcao transacional pode finalizar
    // o estado financeiro do pedido.

    const { error: erroFinalizacao } =
      await admin.rpc(
        "finalizar_cobranca_segura",
        {
          p_tentativa_id: tentativa.id,
          p_estado: financeiro.estado,
          p_order_id: financeiro.orderId,
          p_status: financeiro.status,
          p_status_detail: financeiro.statusDetail,
        }
      );

    if (erroFinalizacao) {
      return resposta({
        error: "Falha na finalizacao financeira.",
      }, 503);
    }

    return resposta({
      received: true,
    });

  } catch {

    return resposta({
      error: "Erro interno.",
    }, 500);

  }
}

export async function GET() {

  return resposta({
    ok: true,
    route: "mercadopago-webhook",
    message: "Webhook Mercado Pago ativo.",
  });

}