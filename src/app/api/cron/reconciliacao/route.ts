import "server-only";

import { NextRequest, NextResponse } from "next/server";

import {
  createHash,
  timingSafeEqual,
} from "node:crypto";

import {
  createClient,
} from "@supabase/supabase-js";

import {
  executarReconciliacao,
} from "@/lib/mercadopago/processar-reconciliacao";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const LIMITE_LOTE = 2;

function responder(
  dados: Record<string, unknown>,
  status = 200
) {
  return NextResponse.json(dados, {
    status,
    headers: {
      "Cache-Control": "no-store, private",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

function autorizado(
  authorization: string | null,
  segredo: string
): boolean {

  if (
    !authorization ||
    authorization.length > 512 ||
    !authorization.startsWith("Bearer ")
  ) {
    return false;
  }

  const recebido = authorization.slice(7);

  const hashRecebido = createHash("sha256")
    .update(recebido)
    .digest();

  const hashEsperado = createHash("sha256")
    .update(segredo)
    .digest();

  return timingSafeEqual(
    hashRecebido,
    hashEsperado
  );
}

export async function GET(request: NextRequest) {

  try {

    const segredo = process.env.CRON_SECRET;

    if (
      !segredo ||
      segredo.length < 32
    ) {
      return responder({
        sucesso: false,
        erro: "Servico nao configurado.",
      }, 503);
    }

    if (
      !autorizado(
        request.headers.get("authorization"),
        segredo
      )
    ) {
      return responder({
        sucesso: false,
        erro: "Nao autorizado.",
      }, 401);
    }

    if (
      process.env.MERCADO_PAGO_RECONCILIACAO_HABILITADA
        !== "true"
    ) {
      return responder({
        sucesso: true,
        habilitado: false,
        processadas: 0,
      });
    }

    const supabaseUrl =
      process.env.NEXT_PUBLIC_SUPABASE_URL;

    const serviceRoleKey =
      process.env.SUPABASE_SERVICE_ROLE_KEY;

    if (!supabaseUrl || !serviceRoleKey) {
      return responder({
        sucesso: false,
        erro: "Servico financeiro indisponivel.",
      }, 503);
    }

    const inicio = Date.now();

    const admin = createClient(
      supabaseUrl,
      serviceRoleKey,
      {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
        },

        global: {
          fetch: (input, init) => fetch(input, {
            ...init,
            signal: init?.signal
              ? AbortSignal.any([
                  init.signal,
                  AbortSignal.timeout(4000),
                ])
              : AbortSignal.timeout(4000),
          }),
        },
      }
    );

    const resultados = await executarReconciliacao(
      admin,
      LIMITE_LOTE
    );

    const resumo = {
      aprovado: 0,
      recusado: 0,
      indefinido: 0,
      nao_encontrado: 0,
      ambiguo: 0,
      incompleto: 0,
      erro: 0,
    };

    for (const resultado of resultados) {
      resumo[resultado.estado]++;
    }

    return responder({

      sucesso: resumo.erro === 0,

      habilitado: true,

      processadas: resultados.length,

      resumo,

      duracaoMs: Date.now() - inicio,

    }, resumo.erro > 0 ? 503 : 200);

  } catch {

    return responder({
      sucesso: false,
      erro: "Falha no processamento da reconciliacao.",
    }, 503);

  }
}