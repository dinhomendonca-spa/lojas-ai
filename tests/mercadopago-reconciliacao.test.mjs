import { test } from "node:test";
import assert from "node:assert/strict";
import { carregarModulo } from "./carregar-modulo.mjs";


const { selecionarOrder } = await carregarModulo("reconciliacao");

const REFERENCIA = "pedido-123";

function criarOrder(alteracoes = {}) {
  return {
    id: "ORD-TESTE-001",
    external_reference: REFERENCIA,
    ...alteracoes,
  };
}

function criarResposta(
  registros = [criarOrder()],
  total = registros.length
) {
  return {
    data: registros,
    paging: {
      total,
    },
  };
}

test("01 - Cobranca unica identificada", () => {
  const resultado = selecionarOrder(
    criarResposta(),
    REFERENCIA
  );

  assert.deepEqual(resultado, {
    estado: "encontrado",
    orderId: "ORD-TESTE-001",
  });
});

test("02 - Nenhuma cobranca encontrada", () => {
  const resultado = selecionarOrder(
    criarResposta([], 0),
    REFERENCIA
  );

  assert.equal(
    resultado.estado,
    "nao_encontrado"
  );
});

test("03 - Multiplas cobrancas bloqueadas", () => {
  const resultado = selecionarOrder(
    criarResposta([
      criarOrder(),
      criarOrder({ id: "ORD-TESTE-002" }),
    ]),
    REFERENCIA
  );

  assert.equal(resultado.estado, "ambiguo");
});

test("04 - Total superior aos registros retornados", () => {
  const resultado = selecionarOrder(
    criarResposta([criarOrder()], 5),
    REFERENCIA
  );

  assert.equal(resultado.estado, "ambiguo");
});

test("05 - Referencia externa divergente", () => {
  const resultado = selecionarOrder(
    criarResposta([
      criarOrder({
        external_reference: "pedido-999",
      }),
    ]),
    REFERENCIA
  );

  assert.equal(resultado.estado, "ambiguo");
});

test("06 - Paginacao ausente", () => {
  const resultado = selecionarOrder(
    { data: [criarOrder()] },
    REFERENCIA
  );

  assert.equal(resultado.estado, "incompleto");
});

test("07 - Total da paginacao invalido", () => {
  for (const total of [
    null,
    -1,
    1.5,
    NaN,
    Infinity,
    "1",
  ]) {
    const resultado = selecionarOrder(
      criarResposta([criarOrder()], total),
      REFERENCIA
    );

    assert.equal(
      resultado.estado,
      "incompleto"
    );
  }
});

test("08 - Registro ausente em resposta nao vazia", () => {
  const resultado = selecionarOrder(
    criarResposta([], 1),
    REFERENCIA
  );

  assert.equal(resultado.estado, "incompleto");
});

test("09 - Total zero com registro existente", () => {
  const resultado = selecionarOrder(
    criarResposta([criarOrder()], 0),
    REFERENCIA
  );

  assert.equal(resultado.estado, "incompleto");
});

test("10 - Registro financeiro invalido", () => {
  const resultado = selecionarOrder(
    criarResposta([null], 1),
    REFERENCIA
  );

  assert.equal(resultado.estado, "incompleto");
});

test("11 - Identificador financeiro ausente", () => {
  const resultado = selecionarOrder(
    criarResposta([
      criarOrder({ id: undefined }),
    ]),
    REFERENCIA
  );

  assert.equal(resultado.estado, "incompleto");
});

test("12 - Identificadores financeiros invalidos", () => {
  for (const id of [
    "",
    "../orders",
    "https://outro-site.com",
    "ord?parametro=1",
    "x".repeat(201),
  ]) {
    const resultado = selecionarOrder(
      criarResposta([criarOrder({ id })]),
      REFERENCIA
    );

    assert.equal(
      resultado.estado,
      "incompleto"
    );
  }
});

test("13 - Referencias externas invalidas", () => {
  for (const referencia of [
    "",
    "pedido-0",
    "pedido--1",
    "pedido-abc",
    "pedido-123?teste=1",
  ]) {
    assert.throws(() =>
      selecionarOrder(
        criarResposta(),
        referencia
      )
    );
  }
});

test("14 - Estruturas de resposta invalidas", () => {
  for (const resposta of [
    null,
    undefined,
    [],
    {},
    { data: {} },
    { data: "invalido" },
  ]) {
    assert.throws(() =>
      selecionarOrder(
        resposta,
        REFERENCIA
      )
    );
  }
});

test("15 - Cobranca encontrada nao significa pagamento aprovado", () => {
  const resultado = selecionarOrder(
    criarResposta([
      criarOrder({
        status: "processing",
      }),
    ]),
    REFERENCIA
  );

  assert.deepEqual(resultado, {
    estado: "encontrado",
    orderId: "ORD-TESTE-001",
  });

  assert.equal(resultado.aprovado, undefined);
});