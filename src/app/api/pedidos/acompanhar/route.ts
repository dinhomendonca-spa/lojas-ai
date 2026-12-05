import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export const runtime = "nodejs";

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

export async function POST(request: NextRequest) {
  try {
    const supabaseUrl =
      process.env.NEXT_PUBLIC_SUPABASE_URL;

    const serviceRoleKey =
      process.env.SUPABASE_SERVICE_ROLE_KEY;

    if (!supabaseUrl || !serviceRoleKey) {
      return responder(
        { erro: "Servidor indisponivel." },
        503
      );
    }

    const texto = await request.text();

    if (Buffer.byteLength(texto, "utf8") > 4096) {
      return responder(
        { erro: "Requisicao muito grande." },
        413
      );
    }

    let body;

    try {
      body = JSON.parse(texto);
    } catch {
      return responder(
        { erro: "JSON invalido." },
        400
      );
    }

    if (
      !body ||
      typeof body !== "object" ||
      Array.isArray(body)
    ) {
      return responder(
        { erro: "Requisicao invalida." },
        400
      );
    }

    const pedidoId = body.pedidoId;
    const token = body.tokenPublico;

    if (
      typeof pedidoId !== "number" ||
      !Number.isSafeInteger(pedidoId) ||
      pedidoId <= 0
    ) {
      return responder(
        { erro: "Pedido invalido." },
        400
      );
    }

    const uuidV4 =
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

    if (
      typeof token !== "string" ||
      !uuidV4.test(token)
    ) {
      return responder(
        { erro: "Token invalido." },
        400
      );
    }

    const supabase = createClient(
      supabaseUrl,
      serviceRoleKey,
      {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
        },
      }
    );

    const { data, error } = await supabase
      .from("pedidos")
      .select(`
        id,
        loja_id,
        status,
        tipo_entrega,
        forma_pagamento,
        subtotal,
        taxa_entrega,
        total,
        criado_em,
        atualizado_em,
        pago_em,
        pedido_itens (
          id,
          nome,
          preco,
          quantidade,
          subtotal
        )
      `)
      .eq("id", pedidoId)
      .eq("token_publico", token)
      .maybeSingle();

    if (error) {
      console.error(
        "[pedidos/acompanhar] Falha:",
        error.code
      );

      return responder(
        { erro: "Nao foi possivel consultar o pedido." },
        500
      );
    }

    if (!data) {
      return responder(
        { erro: "Pedido nao encontrado." },
        404
      );
    }

    return responder({
      sucesso: true,
      pedido: data,
    });

  } catch {
    console.error(
      "[pedidos/acompanhar] Erro interno."
    );

    return responder(
      { erro: "Erro interno do servidor." },
      500
    );
  }
}