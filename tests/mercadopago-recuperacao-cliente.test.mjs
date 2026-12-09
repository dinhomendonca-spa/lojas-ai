import { test } from "node:test";
import assert from "node:assert/strict";
import { carregarModulo } from "./carregar-modulo.mjs";

const {
  recuperarPagamento,
  gerarLinkAcompanhamento,
  permiteNovaTentativa,
} = await carregarModulo("recuperacao-cliente");

const CHAVE = "550e8400-e29b-41d4-a716-446655440000";

const TOKEN = "550e8400-e29b-41d4-a716-446655440001";

function criarPagamento(alteracoes = {}) {
  return {
    pedidoId: 123,
    tokenPublico: TOKEN,
    total: 100,
    estado: "indefinido",
    statusPedido: "aguardando_pagamento",
    pagoEm: null,
    criadoEm: "2026-12-03T12:00:00Z",
    ...alteracoes,
  };
}

function simularAPI(t, dados, status = 200) {
  const chamadas = [];

  t.mock.method(
    globalThis,
    "fetch",
    async (url, opcoes) => {
      chamadas.push({ url, opcoes });

      return new Response(
        JSON.stringify(dados),
        {
          status,
          headers: {
            "Content-Type": "application/json",
          },
        }
      );
    }
  );

  return chamadas;
}

function respostaValida(alteracoes = {}) {
  return {
    sucesso: true,
    pagamento: criarPagamento(alteracoes),
  };
}

test("01 - Recuperacao de pagamento valido", async (t) => {
  simularAPI(t, respostaValida());

  const resultado = await recuperarPagamento(
    1,
    CHAVE
  );

  assert.equal(resultado.estado, "encontrado");
  assert.equal(resultado.pagamento.pedidoId, 123);
  assert.equal(resultado.pagamento.tokenPublico, TOKEN);
  assert.equal(resultado.pagamento.total, 100);
});

test("02 - Chave enviada no corpo e nao na URL", async (t) => {
  const chamadas = simularAPI(
    t,
    respostaValida()
  );

  await recuperarPagamento(1, CHAVE);

  assert.equal(chamadas.length, 1);

  assert.equal(
    chamadas[0].url,
    "/api/mercadopago/recuperar"
  );

  assert.equal(chamadas[0].opcoes.method, "POST");

  assert.deepEqual(
    JSON.parse(chamadas[0].opcoes.body),
    {
      loja_id: 1,
      chave_idempotencia: CHAVE,
    }
  );

  assert.equal(
    chamadas[0].opcoes.cache,
    "no-store"
  );

  assert.equal(
    chamadas[0].opcoes.redirect,
    "error"
  );
});

test("03 - Identificador de loja invalido", async (t) => {
  const chamadas = simularAPI(t, {});

  for (const lojaId of [0, -1, 1.5, NaN]) {
    const resultado =
      await recuperarPagamento(lojaId, CHAVE);

    assert.equal(resultado.estado, "invalido");
  }

  assert.equal(chamadas.length, 0);
});

test("04 - Chave de recuperacao invalida", async (t) => {
  const chamadas = simularAPI(t, {});

  for (const chave of [
    "",
    "invalido",
    null,
    undefined,
  ]) {
    const resultado =
      await recuperarPagamento(1, chave);

    assert.equal(resultado.estado, "invalido");
  }

  assert.equal(chamadas.length, 0);
});

test("05 - Pagamento nao encontrado", async (t) => {
  simularAPI(t, { sucesso: false }, 404);

  const resultado =
    await recuperarPagamento(1, CHAVE);

  assert.equal(
    resultado.estado,
    "nao_encontrado"
  );
});

test("06 - Servico indisponivel", async (t) => {
  simularAPI(t, { sucesso: false }, 503);

  const resultado =
    await recuperarPagamento(1, CHAVE);

  assert.equal(
    resultado.estado,
    "indisponivel"
  );
});

test("07 - Falha de conexao tratada", async (t) => {
  t.mock.method(
    globalThis,
    "fetch",
    async () => {
      throw new Error("Falha simulada.");
    }
  );

  const resultado =
    await recuperarPagamento(1, CHAVE);

  assert.equal(
    resultado.estado,
    "indisponivel"
  );
});

test("08 - Resposta incompleta rejeitada", async (t) => {
  simularAPI(t, {
    sucesso: true,
    pagamento: {
      pedidoId: 123,
    },
  });

  const resultado =
    await recuperarPagamento(1, CHAVE);

  assert.equal(resultado.estado, "invalido");
});

test("09 - Token de acompanhamento invalido", async (t) => {
  simularAPI(
    t,
    respostaValida({
      tokenPublico: "token-invalido",
    })
  );

  const resultado =
    await recuperarPagamento(1, CHAVE);

  assert.equal(resultado.estado, "invalido");
});

test("10 - Valor financeiro invalido", async (t) => {
  simularAPI(
    t,
    respostaValida({ total: -100 })
  );

  const resultado =
    await recuperarPagamento(1, CHAVE);

  assert.equal(resultado.estado, "invalido");
});

test("11 - Aprovacao sem data de pagamento bloqueada", async (t) => {
  simularAPI(
    t,
    respostaValida({
      estado: "aprovado",
      pagoEm: null,
    })
  );

  const resultado =
    await recuperarPagamento(1, CHAVE);

  assert.equal(resultado.estado, "invalido");
});

test("12 - Pagamento aprovado recuperado", async (t) => {
  simularAPI(
    t,
    respostaValida({
      estado: "aprovado",
      statusPedido: "novo",
      pagoEm: "2026-12-03T12:01:00Z",
    })
  );

  const resultado =
    await recuperarPagamento(1, CHAVE);

  assert.equal(resultado.estado, "encontrado");

  assert.equal(
    resultado.pagamento.estado,
    "aprovado"
  );

  assert.equal(
    permiteNovaTentativa(resultado.pagamento),
    false
  );
});

test("13 - Recusa definitiva permite nova tentativa", async (t) => {
  simularAPI(
    t,
    respostaValida({
      estado: "recusado",
      statusPedido: "pagamento_recusado",
      pagoEm: null,
    })
  );

  const resultado =
    await recuperarPagamento(1, CHAVE);

  assert.equal(resultado.estado, "encontrado");

  assert.equal(
    permiteNovaTentativa(resultado.pagamento),
    true
  );
});

test("14 - Estados financeiros incertos bloqueiam nova tentativa", () => {
  for (const estado of [
    "sem_tentativa",
    "pendente",
    "processando",
    "indefinido",
    "aprovado",
  ]) {
    assert.equal(
      permiteNovaTentativa(
        criarPagamento({ estado })
      ),
      false
    );
  }

  assert.equal(
    permiteNovaTentativa(
      criarPagamento({
        estado: "recusado",
        statusPedido: "aguardando_pagamento",
      })
    ),
    false
  );

  assert.equal(
    permiteNovaTentativa(
      criarPagamento({
        estado: "recusado",
        statusPedido: "pagamento_recusado",
        pagoEm: "2026-12-03T12:01:00Z",
      })
    ),
    false
  );
});

test("15 - Link de acompanhamento seguro", () => {
  const pagamento = criarPagamento();

  assert.equal(
    gerarLinkAcompanhamento(pagamento),
    `/pedido/123#token=${TOKEN}`
  );

  assert.throws(() =>
    gerarLinkAcompanhamento(
      criarPagamento({ tokenPublico: "invalido" })
    )
  );

  assert.throws(() =>
    gerarLinkAcompanhamento(
      criarPagamento({ pedidoId: -1 })
    )
  );
});