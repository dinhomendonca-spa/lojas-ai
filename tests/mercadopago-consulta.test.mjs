import { test } from "node:test";
import assert from "node:assert/strict";
import { carregarModulo } from "./carregar-modulo.mjs";


const {
  consultarOrder,
  pesquisarOrders,
  ErroConsultaMercadoPago,
} = await carregarModulo("consulta");

const TOKEN = "token-ficticio-testes";

function simularFetch(t, resposta, status = 200) {
  const chamadas = [];

  t.mock.method(
    globalThis,
    "fetch",
    async (url, opcoes) => {
      chamadas.push({
        url: new URL(url),
        opcoes,
      });

      return new Response(
        JSON.stringify(resposta),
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

test("01 - Consulta de Order pelo identificador", async (t) => {
  const chamadas = simularFetch(t, {
    id: "ORD-TESTE-001",
  });

  const resultado = await consultarOrder(
    TOKEN,
    "ORD-TESTE-001"
  );

  assert.equal(resultado.id, "ORD-TESTE-001");

  assert.equal(chamadas.length, 1);

  assert.equal(
    chamadas[0].url.href,
    "https://api.mercadopago.com/v1/orders/ORD-TESTE-001"
  );
});

test("02 - Operacao exclusivamente GET", async (t) => {
  const chamadas = simularFetch(t, {});

  await consultarOrder(TOKEN, "ORD-TESTE");

  assert.equal(chamadas[0].opcoes.method, "GET");
  assert.equal(chamadas[0].opcoes.body, undefined);
});

test("03 - Cabecalho de autenticacao", async (t) => {
  const chamadas = simularFetch(t, {});

  await consultarOrder(TOKEN, "ORD-TESTE");

  assert.equal(
    chamadas[0].opcoes.headers.Authorization,
    `Bearer ${TOKEN}`
  );
});

test("04 - Cache financeiro desabilitado", async (t) => {
  const chamadas = simularFetch(t, {});

  await consultarOrder(TOKEN, "ORD-TESTE");

  assert.equal(
    chamadas[0].opcoes.cache,
    "no-store"
  );
});

test("05 - Redirecionamentos bloqueados", async (t) => {
  const chamadas = simularFetch(t, {});

  await consultarOrder(TOKEN, "ORD-TESTE");

  assert.equal(
    chamadas[0].opcoes.redirect,
    "error"
  );
});

test("06 - Sinal de timeout configurado", async (t) => {
  const chamadas = simularFetch(t, {});

  await consultarOrder(TOKEN, "ORD-TESTE");

  assert.ok(
    chamadas[0].opcoes.signal instanceof AbortSignal
  );

  assert.equal(
    chamadas[0].opcoes.signal.aborted,
    false
  );
});

test("07 - Identificadores invalidos bloqueados", async (t) => {
  const chamadas = simularFetch(t, {});

  for (const id of [
    "",
    "../orders",
    "https://outro-site.com",
    "ord?parametro=teste",
    "x".repeat(201),
  ]) {
    await assert.rejects(
      () => consultarOrder(TOKEN, id)
    );
  }

  assert.equal(chamadas.length, 0);
});

test("08 - Credencial ausente bloqueada", async (t) => {
  const chamadas = simularFetch(t, {});

  await assert.rejects(
    () => consultarOrder("", "ORD-TESTE")
  );

  assert.equal(chamadas.length, 0);
});

test("09 - Erro HTTP 401 tratado", async (t) => {
  simularFetch(t, {}, 401);

  await assert.rejects(
    () => consultarOrder(TOKEN, "ORD-TESTE"),
    (erro) =>
      erro instanceof ErroConsultaMercadoPago &&
      erro.status === 401
  );
});

test("10 - Order inexistente tratada", async (t) => {
  simularFetch(t, {}, 404);

  await assert.rejects(
    () => consultarOrder(TOKEN, "ORD-TESTE"),
    (erro) =>
      erro instanceof ErroConsultaMercadoPago &&
      erro.status === 404
  );
});

test("11 - Indisponibilidade externa tratada", async (t) => {
  simularFetch(t, {}, 503);

  await assert.rejects(
    () => consultarOrder(TOKEN, "ORD-TESTE"),
    (erro) =>
      erro instanceof ErroConsultaMercadoPago &&
      erro.status === 503
  );
});

test("12 - Pesquisa por referencia externa", async (t) => {
  const chamadas = simularFetch(t, {
    data: [],
  });

  const criadoEm = new Date(
    Date.now() - 3600000
  ).toISOString();

  await pesquisarOrders(
    TOKEN,
    "pedido-123",
    criadoEm
  );

  const url = chamadas[0].url;

  assert.equal(
    url.origin,
    "https://api.mercadopago.com"
  );

  assert.equal(url.pathname, "/v1/orders");

  assert.equal(
    url.searchParams.get("external_reference"),
    "pedido-123"
  );

  assert.equal(
    url.searchParams.get("type"),
    "online"
  );

  assert.equal(chamadas[0].opcoes.method, "GET");
});

test("13 - Intervalo e paginacao da pesquisa", async (t) => {
  const chamadas = simularFetch(t, {
    data: [],
  });

  const criado = Date.now() - 3600000;

  await pesquisarOrders(
    TOKEN,
    "pedido-123",
    new Date(criado).toISOString()
  );

  const parametros = chamadas[0].url.searchParams;

  assert.equal(parametros.get("page"), "1");
  assert.equal(parametros.get("page_size"), "20");
  assert.equal(parametros.get("sort_by"), "created_date");
  assert.equal(parametros.get("sort_order"), "desc");

  assert.equal(
    Date.parse(parametros.get("begin_date")),
    criado - 600000
  );

  assert.ok(
    Date.parse(parametros.get("end_date")) >= criado
  );
});

test("14 - Referencia externa invalida bloqueada", async (t) => {
  const chamadas = simularFetch(t, {});

  await assert.rejects(
    () => pesquisarOrders(
      TOKEN,
      "referencia-invalida",
      new Date().toISOString()
    )
  );

  assert.equal(chamadas.length, 0);
});

test("15 - Datas invalidas bloqueadas", async (t) => {
  const chamadas = simularFetch(t, {});

  for (const data of [
    "data-invalida",
    new Date(Date.now() + 3600000).toISOString(),
  ]) {
    await assert.rejects(
      () => pesquisarOrders(
        TOKEN,
        "pedido-123",
        data
      )
    );
  }

  assert.equal(chamadas.length, 0);
});