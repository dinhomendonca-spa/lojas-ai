import { test } from "node:test";
import assert from "node:assert/strict";
import { carregarModulo } from "./carregar-modulo.mjs";

const {
  referenciaFinanceiraValida,
  gerarReferenciaFinanceira,
  validarReferenciaFinanceira,
} = await carregarModulo("referencia");

const { validarOrderFinanceira } =
  await carregarModulo("validacao");

const { selecionarOrder } =
  await carregarModulo("reconciliacao");

const { pesquisarOrders } =
  await carregarModulo("consulta");

const UUID = "550e8400-e29b-41d4-a716-446655440000";
const REFERENCIA = `lojas-ai-${UUID}`;

test("01 - Referencia legada valida", () => {
  assert.equal(
    referenciaFinanceiraValida("pedido-123"),
    true
  );
});

test("02 - Referencia UUID valida", () => {
  assert.equal(
    referenciaFinanceiraValida(REFERENCIA),
    true
  );
});

test("03 - Geracao da referencia financeira", () => {
  assert.equal(
    gerarReferenciaFinanceira(UUID),
    REFERENCIA
  );
});

test("04 - UUID invalido rejeitado", () => {
  assert.throws(() =>
    gerarReferenciaFinanceira("uuid-invalido")
  );
});

test("05 - Referencias invalidas rejeitadas", () => {
  for (const valor of [
    null,
    undefined,
    123,
    "",
    "pedido-0",
    "pedido--1",
    "pedido-abc",
    "lojas-ai-invalido",
  ]) {
    assert.equal(
      referenciaFinanceiraValida(valor),
      false
    );
  }
});

test("06 - Referencia correspondente", () => {
  assert.equal(
    validarReferenciaFinanceira(
      REFERENCIA,
      REFERENCIA
    ),
    true
  );
});

test("07 - Referencia divergente bloqueada", () => {
  assert.equal(
    validarReferenciaFinanceira(
      "pedido-999",
      REFERENCIA
    ),
    false
  );
});

test("08 - Referencias invalidas nao correspondem", () => {
  assert.equal(
    validarReferenciaFinanceira("abc", "abc"),
    false
  );
});

test("09 - Validacao financeira com referencia UUID", () => {
  const resultado = validarOrderFinanceira(
    {
      id: "ORD-TESTE-001",
      external_reference: REFERENCIA,
      currency_id: "BRL",
      total_amount: "100.00",
      total_paid_amount: "100.00",
      status: "processed",
      transactions: {
        payments: [{
          amount: "100.00",
          paid_amount: "100.00",
          status: "processed",
          status_detail: "accredited",
        }],
      },
    },
    123,
    100,
    "ORD-TESTE-001",
    REFERENCIA
  );

  assert.equal(resultado.estado, "aprovado");
});

test("10 - Reconciliacao com referencia UUID", () => {
  const resultado = selecionarOrder(
    {
      data: [{
        id: "ORD-TESTE-001",
        external_reference: REFERENCIA,
      }],
      paging: { total: 1 },
    },
    REFERENCIA
  );

  assert.equal(resultado.estado, "encontrado");
});

test("11 - Pesquisa com referencia UUID", async (t) => {
  t.mock.method(
    globalThis,
    "fetch",
    async (url) => {
      assert.equal(
        new URL(url).searchParams.get("external_reference"),
        REFERENCIA
      );

      return new Response(
        JSON.stringify({
          data: [],
          paging: { total: 0 },
        }),
        { status: 200 }
      );
    }
  );

  await pesquisarOrders(
    "token-ficticio",
    REFERENCIA,
    new Date(Date.now() - 60000).toISOString()
  );
});