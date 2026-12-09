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

    if (Buffer.byteLength(texto, "utf8") > 65536) {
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

    const lojaId = body.lojaId;
    const chave = body.chaveIdempotencia;

    if (
      typeof lojaId !== "number" ||
      !Number.isSafeInteger(lojaId) ||
      lojaId <= 0
    ) {
      return responder(
        { erro: "Loja invalida." },
        400
      );
    }

    const uuidV4 =
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

    if (
      typeof chave !== "string" ||
      !uuidV4.test(chave)
    ) {
      return responder(
        { erro: "Chave de idempotencia invalida." },
        400
      );
    }

    if (
      !Array.isArray(body.itens) ||
      body.itens.length < 1 ||
      body.itens.length > 100
    ) {
      return responder(
        { erro: "Carrinho invalido." },
        400
      );
    }

    const itens: {
      id: number;
      quantidade: number;
    }[] = [];

    const produtos = new Set<number>();

    for (const item of body.itens) {
      if (
        !item ||
        typeof item.id !== "number" ||
        !Number.isSafeInteger(item.id) ||
        item.id <= 0 ||
        typeof item.quantidade !== "number" ||
        !Number.isInteger(item.quantidade) ||
        item.quantidade < 1 ||
        item.quantidade > 999
      ) {
        return responder(
          { erro: "Item invalido." },
          400
        );
      }

      if (produtos.has(item.id)) {
        return responder(
          { erro: "Produtos duplicados." },
          400
        );
      }

      produtos.add(item.id);

      itens.push({
        id: item.id,
        quantidade: item.quantidade,
      });
    }

    itens.sort((a, b) => a.id - b.id);

    const nome =
      typeof body.clienteNome === "string"
        ? body.clienteNome.trim()
        : "";

    const telefone =
      typeof body.clienteTelefone === "string"
        ? body.clienteTelefone.replace(/\D/g, "")
        : "";

    if (nome.length < 2 || nome.length > 150) {
      return responder(
        { erro: "Nome invalido." },
        400
      );
    }

    if (!/^[0-9]{10,11}$/.test(telefone)) {
      return responder(
        { erro: "Telefone invalido." },
        400
      );
    }

    const tipoEntrega = body.tipoEntrega;

    if (
      tipoEntrega !== "entrega" &&
      tipoEntrega !== "retirada"
    ) {
      return responder(
        { erro: "Tipo de entrega invalido." },
        400
      );
    }

    function textoCampo(valor: unknown) {
      return typeof valor === "string"
        ? valor.trim()
        : "";
    }

    const rua =
      tipoEntrega === "entrega"
        ? textoCampo(body.rua)
        : "";

    const numero =
      tipoEntrega === "entrega"
        ? textoCampo(body.numero)
        : "";

    const bairro =
      tipoEntrega === "entrega"
        ? textoCampo(body.bairro)
        : "";

    const complemento =
      tipoEntrega === "entrega"
        ? textoCampo(body.complemento)
        : "";

    if (
      tipoEntrega === "entrega" &&
      (!rua || !numero || !bairro)
    ) {
      return responder(
        { erro: "Endereco incompleto." },
        400
      );
    }

    if (
      rua.length > 250 ||
      numero.length > 30 ||
      bairro.length > 150 ||
      complemento.length > 250
    ) {
      return responder(
        { erro: "Endereco invalido." },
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

    const { data, error } = await supabase.rpc(
      "criar_pedido_seguro",
      {
        p_loja_id: lojaId,
        p_chave_idempotencia: chave,
        p_itens: itens,
        p_cliente_nome: nome,
        p_cliente_telefone: telefone,
        p_tipo_entrega: tipoEntrega,
        p_rua: rua,
        p_numero: numero,
        p_bairro: bairro,
        p_complemento: complemento,
      }
    );

    if (error) {
      const mensagensPermitidas = new Set([
        "Identificacao invalida.",
        "Carrinho invalido.",
        "Quantidade de itens invalida.",
        "Nome do cliente invalido.",
        "Telefone invalido.",
        "Tipo de entrega invalido.",
        "Endereco incompleto.",
        "Endereco invalido.",
        "Loja nao encontrada.",
        "Loja indisponivel.",
        "Pix indisponivel.",
        "Retirada indisponivel.",
        "Entrega indisponivel.",
        "Taxa de entrega invalida.",
        "Item invalido.",
        "Produtos duplicados no carrinho.",
        "Quantidade invalida.",
        "Produto indisponivel.",
        "Estoque insuficiente.",
        "Preco invalido.",
        "Valor minimo do pedido nao atingido.",
        "Total invalido.",
      ]);

      if (
        error.message ===
        "Chave reutilizada com dados diferentes."
      ) {
        return responder(
          { erro: error.message },
          409
        );
      }

      if (mensagensPermitidas.has(error.message)) {
        return responder(
          { erro: error.message },
          422
        );
      }

      console.error(
        "[pedidos/criar] Falha RPC:",
        error.code
      );

      return responder(
        { erro: "Nao foi possivel criar o pedido." },
        500
      );
    }

    if (!data || typeof data !== "object") {
      return responder(
        { erro: "Resposta invalida do servidor." },
        500
      );
    }

    return responder(
      {
        sucesso: true,
        pedidoId: data.pedidoId,
        tokenPublico: data.tokenPublico,
        subtotal: data.subtotal,
        taxaEntrega: data.taxaEntrega,
        total: data.total,
        reutilizado: data.reutilizado,
      },
      data.reutilizado ? 200 : 201
    );
  } catch {
    console.error(
      "[pedidos/criar] Erro interno."
    );

    return responder(
      { erro: "Erro interno do servidor." },
      500
    );
  }
}