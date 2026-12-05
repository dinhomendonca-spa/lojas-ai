import { test } from "node:test";
import assert from "node:assert/strict";
import { carregarModulo } from "./carregar-modulo.mjs";


// Carregar o modulo sem a restricao server-only
// exclusivamente no ambiente de testes Node.js.

const {
  validarOrderFinanceira,
  valorEmCentavos,
} = await carregarModulo("validacao");

function criarOrder() {
  return {
    id: "ORD-TESTE-001",
    external_reference: "pedido-1",
    currency_id: "BRL",
    total_amount: "100.00",
    total_paid_amount: "100.00",
    status: "processed",
    status_detail: "accredited",
    transactions: {
      payments: [
        {
          amount: "100.00",
          paid_amount: "100.00",
          status: "processed",
          status_detail: "accredited",
        },
      ],
    },
  };
}

test("01 - Conversao monetaria correta", () => {
  assert.equal(valorEmCentavos("100.00"), 10000);
  assert.equal(valorEmCentavos("0.01"), 1);
  assert.equal(valorEmCentavos(19.99), 1999);
});

test("02 - Valores invalidos rejeitados", () => {
  for (const valor of [
    null,
    undefined,
    -1,
    NaN,
    Infinity,
    "",
    "abc",
    "10.999",
    "100,00",
  ]) {
    assert.equal(valorEmCentavos(valor), null);
  }
});

test("03 - Pagamento aprovado corretamente", () => {
  const resultado = validarOrderFinanceira(
    criarOrder(),
    1,
    100
  );

  assert.equal(resultado.estado, "aprovado");
  assert.equal(resultado.valor, 100);
  assert.equal(resultado.orderId, "ORD-TESTE-001");
});

test("04 - Referencia externa divergente", () => {
  const order = criarOrder();
  order.external_reference = "pedido-999";

  assert.throws(() =>
    validarOrderFinanceira(order, 1, 100)
  );
});

test("05 - Valor total manipulado", () => {
  const order = criarOrder();
  order.total_amount = "0.01";

  assert.throws(() =>
    validarOrderFinanceira(order, 1, 100)
  );
});

test("06 - Valor da transacao divergente", () => {
  const order = criarOrder();
  order.transactions.payments[0].amount = "50.00";

  assert.throws(() =>
    validarOrderFinanceira(order, 1, 100)
  );
});

test("07 - Valor efetivamente pago insuficiente", () => {
  const order = criarOrder();
  order.total_paid_amount = "50.00";
  order.transactions.payments[0].paid_amount = "50.00";

  assert.throws(() =>
    validarOrderFinanceira(order, 1, 100)
  );
});

test("08 - Identificador financeiro divergente", () => {
  assert.throws(() =>
    validarOrderFinanceira(
      criarOrder(),
      1,
      100,
      "ORD-OUTRO"
    )
  );
});

test("09 - Moeda incorreta bloqueada", () => {
  const order = criarOrder();
  order.currency_id = "USD";

  assert.throws(() =>
    validarOrderFinanceira(order, 1, 100)
  );
});

test("10 - Pagamento recusado", () => {
  const order = criarOrder();

  order.status = "failed";
  order.total_paid_amount = "0.00";

  order.transactions.payments[0].status = "failed";
  order.transactions.payments[0].paid_amount = "0.00";

  const resultado = validarOrderFinanceira(
    order,
    1,
    100
  );

  assert.equal(resultado.estado, "recusado");
});

test("11 - Pagamento em processamento", () => {
  const order = criarOrder();

  order.status = "processing";
  order.transactions.payments[0].status = "processing";

  const resultado = validarOrderFinanceira(
    order,
    1,
    100
  );

  assert.equal(resultado.estado, "indefinido");
});

test("12 - Resposta sem transacao bloqueada", () => {
  const order = criarOrder();
  order.transactions.payments = [];

  assert.throws(() =>
    validarOrderFinanceira(order, 1, 100)
  );
});

test("13 - Multiplas transacoes bloqueadas", () => {
  const order = criarOrder();

  order.transactions.payments.push(
    order.transactions.payments[0]
  );

  assert.throws(() =>
    validarOrderFinanceira(order, 1, 100)
  );
});

test("14 - Resposta incompleta bloqueada", () => {
  assert.throws(() =>
    validarOrderFinanceira({}, 1, 100)
  );

  assert.throws(() =>
    validarOrderFinanceira(null, 1, 100)
  );
});

test("15 - Aprovacao sem valor pago bloqueada", () => {
  const order = criarOrder();

  delete order.total_paid_amount;
  delete order.transactions.payments[0].paid_amount;

  assert.throws(() =>
    validarOrderFinanceira(order, 1, 100)
  );
});