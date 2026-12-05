import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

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
      "Cache-Control": "no-store, private",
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

export async function POST(request: NextRequest) {

  try {

    const tamanho = Number(
      request.headers.get("content-length") ?? 0
    );

    if (tamanho > 4096) {
      return responder({
        sucesso: false,
        erro: "Requisicao muito grande.",
      }, 413);
    }

    const reader = request.body?.getReader();

    if (!reader) {
      return responder({
        sucesso: false,
        erro: "Requisicao invalida.",
      }, 400);
    }

    const partes: Uint8Array[] = [];
    let bytes = 0;

    try {
      while (true) {

        const { done, value } =
          await reader.read();

        if (done) break;

        bytes += value.byteLength;

        if (bytes > 4096) {

          await reader.cancel();

          return responder({
            sucesso: false,
            erro: "Requisicao muito grande.",
          }, 413);
        }

        partes.push(value);
      }
    } finally {
      reader.releaseLock();
    }

    let body: unknown;

    try {

      body = JSON.parse(
        Buffer.concat(partes).toString("utf8")
      );

    } catch {

      return responder({
        sucesso: false,
        erro: "JSON invalido.",
      }, 400);

    }

    if (!objeto(body)) {
      return responder({
        sucesso: false,
        erro: "Requisicao invalida.",
      }, 400);
    }

    const lojaId = body.loja_id;

    const chave = body.chave_idempotencia;

    if (
      typeof lojaId !== "number" ||
      !Number.isSafeInteger(lojaId) ||
      lojaId <= 0
    ) {
      return responder({
        sucesso: false,
        erro: "Loja invalida.",
      }, 400);
    }

    if (
      typeof chave !== "string" ||
      !UUID.test(chave)
    ) {
      return responder({
        sucesso: false,
        erro: "Chave de recuperacao invalida.",
      }, 400);
    }

    const supabaseUrl =
      process.env.NEXT_PUBLIC_SUPABASE_URL;

    const serviceRoleKey =
      process.env.SUPABASE_SERVICE_ROLE_KEY;

    if (!supabaseUrl || !serviceRoleKey) {
      return responder({
        sucesso: false,
        erro: "Servico indisponivel.",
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

    // Consulta exclusivamente de leitura.

    const { data, error } = await admin.rpc(
      "recuperar_pagamento_cartao",
      {
        p_loja_id: lojaId,
        p_chave_idempotencia: chave.toLowerCase(),
      }
    );

    if (error) {
      return responder({
        sucesso: false,
        erro: "Consulta financeira indisponivel.",
      }, 503);
    }

    if (data === null) {
      return responder({
        sucesso: false,
        erro: "Pagamento nao localizado.",
      }, 404);
    }

    if (
      !objeto(data) ||
      typeof data.pedidoId !== "number" ||
      !Number.isSafeInteger(data.pedidoId) ||
      data.pedidoId <= 0 ||
      typeof data.tokenPublico !== "string" ||
      !UUID.test(data.tokenPublico) ||
      typeof data.estado !== "string" ||
      ![
        "sem_tentativa",
        "pendente",
        "processando",
        "indefinido",
        "aprovado",
        "recusado",
      ].includes(data.estado)
    ) {
      return responder({
        sucesso: false,
        erro: "Resposta financeira invalida.",
      }, 503);
    }

    // Retornar somente os campos necessarios
    // para recuperar e acompanhar o pedido.

    return responder({
      sucesso: true,
      pagamento: {
        pedidoId: data.pedidoId,
        tokenPublico: data.tokenPublico,
        total: data.total,
        estado: data.estado,
        statusPedido: data.statusPedido,
        pagoEm: data.pagoEm,
        criadoEm: data.criadoEm,
      },
    });

  } catch {

    return responder({
      sucesso: false,
      erro: "Nao foi possivel recuperar o pagamento.",
    }, 500);

  }
}