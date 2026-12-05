import { test } from "node:test";
import assert from "node:assert/strict";
import { carregarModulo } from "./carregar-modulo.mjs";

const {
  reconciliarCobranca,
  executarReconciliacao,
} = await carregarModulo("processar-reconciliacao");

const UUID = "550e8400-e29b-41d4-a716-446655440000";

const BLOQUEIO = "550e8400-e29b-41d4-a716-446655440001";

const REFERENCIA = `lojas-ai-${UUID}`;

function criarCobranca(alteracoes = {}) {
  return {
    tentativa_id: UUID,
    pedido_id: 123,
    loja_id: 1,
    valor: 100,
    estado: "indefinido",
    order_id: "ORD-TESTE-001",
    referencia_externa: REFERENCIA,
    mercado_pago_user_id: "123456789",
    live_mode: false,

    criado_em:
      new Date(Date.now() - 600000).toISOString(),

    atualizado_em:
      new Date(Date.now() - 600000).toISOString(),

    bloqueio_id: BLOQUEIO,

    bloqueado_ate:
      new Date(Date.now() + 600000).toISOString(),

    numero_tentativa: 1,

    ...alteracoes,
  };
}

function criarConta(alteracoes = {}) {
  return {
    access_token: "TOKEN-FICTICIO",
    mercado_pago_user_id: "123456789",
    live_mode: false,

    expires_at:
      new Date(Date.now() + 3600000).toISOString(),

    ...alteracoes,
  };
}

function criarOrder(alteracoes = {}) {
  return {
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

    ...alteracoes,
  };
}

function criarAdmin({
  conta = criarConta(),
  pendencias = [],
  erroConta = null,
  erroFinalizacao = null,
  erroEncerramento = null,
  erroReserva = null,
  sucessoFinalizacao = true,
  sucessoEncerramento = true,
  estadoFinanceiro = "indefinido",
} = {}) {

  const chamadas = [];

  const admin = {

    from(tabela) {

      assert.equal(
        tabela,
        "mercado_pago_contas"
      );

      return {

        select() {
          return this;
        },

        eq(campo, valor) {

          chamadas.push({
            tipo: "consulta-conta",
            campo,
            valor,
          });

          return this;
        },

        async maybeSingle() {

          return {
            data: conta,
            error: erroConta,
          };

        },
      };
    },

    async rpc(funcao, parametros) {

      chamadas.push({
        tipo: "rpc",
        funcao,
        parametros,
      });

      if (
        funcao ===
        "reservar_cobrancas_pendentes"
      ) {
        return {
          data: pendencias,
          error: erroReserva,
        };
      }

      if (
        funcao ===
        "finalizar_reconciliacao_segura"
      ) {
        return {
          data: {
            sucesso: sucessoFinalizacao,
          },
          error: erroFinalizacao,
        };
      }

      if (
        funcao ===
        "encerrar_reserva_reconciliacao"
      ) {
        return {
          data: {
            reservaEncerrada:
              sucessoEncerramento,

            estadoFinanceiro,
          },
          error: erroEncerramento,
        };
      }

      throw new Error(
        "RPC inesperada: " + funcao
      );
    },
  };

  return { admin, chamadas };
}

function simularAPI(t, respostas = []) {

  const chamadas = [];

  t.mock.method(
    globalThis,
    "fetch",
    async (url, opcoes) => {

      chamadas.push({
        url: new URL(url),
        opcoes,
      });

      assert.equal(
        opcoes.method,
        "GET"
      );

      if (respostas.length === 0) {

        throw new Error(
          "Consulta externa inesperada."
        );

      }

      const resposta = respostas.shift();

      return new Response(
        JSON.stringify(resposta),
        { status: 200 }
      );
    }
  );

  return chamadas;
}

function finalizacoes(chamadas) {

  return chamadas.filter(
    (item) =>
      item.funcao ===
      "finalizar_reconciliacao_segura"
  );
}

function encerramentos(chamadas) {

  return chamadas.filter(
    (item) =>
      item.funcao ===
      "encerrar_reserva_reconciliacao"
  );
}

function reservas(chamadas) {

  return chamadas.filter(
    (item) =>
      item.funcao ===
      "reservar_cobrancas_pendentes"
  );
}


// TESTES ANTERIORES ADAPTADOS


test("01 - Reconciliacao de pagamento aprovado", async (t) => {

  const { admin, chamadas } = criarAdmin();

  const consultas = simularAPI(
    t,
    [criarOrder()]
  );

  const resultado = await reconciliarCobranca(
    admin,
    criarCobranca()
  );

  assert.equal(resultado.estado, "aprovado");
  assert.equal(consultas.length, 1);
  assert.equal(finalizacoes(chamadas).length, 1);
  assert.equal(encerramentos(chamadas).length, 0);

  assert.equal(
    finalizacoes(chamadas)[0].parametros.p_estado,
    "aprovado"
  );
});


test("02 - Conta financeira divergente bloqueada", async (t) => {

  const { admin, chamadas } = criarAdmin({
    conta: criarConta({
      mercado_pago_user_id: "999999999",
    }),
  });

  const consultas = simularAPI(t);

  const resultado = await reconciliarCobranca(
    admin,
    criarCobranca()
  );

  assert.equal(resultado.estado, "erro");
  assert.equal(consultas.length, 0);
  assert.equal(finalizacoes(chamadas).length, 0);
  assert.equal(encerramentos(chamadas).length, 1);
});


test("03 - Ambiente financeiro divergente bloqueado", async (t) => {

  const { admin, chamadas } = criarAdmin({
    conta: criarConta({
      live_mode: true,
    }),
  });

  const consultas = simularAPI(t);

  const resultado = await reconciliarCobranca(
    admin,
    criarCobranca()
  );

  assert.equal(resultado.estado, "erro");
  assert.equal(consultas.length, 0);
  assert.equal(encerramentos(chamadas).length, 1);
});


test("04 - Credencial expirada bloqueada", async (t) => {

  const { admin, chamadas } = criarAdmin({
    conta: criarConta({
      expires_at:
        new Date(Date.now() - 60000).toISOString(),
    }),
  });

  const consultas = simularAPI(t);

  const resultado = await reconciliarCobranca(
    admin,
    criarCobranca()
  );

  assert.equal(resultado.estado, "erro");
  assert.equal(consultas.length, 0);
  assert.equal(encerramentos(chamadas).length, 1);
});


test("05 - Conta financeira inexistente", async (t) => {

  const { admin, chamadas } = criarAdmin({
    conta: null,
  });

  const consultas = simularAPI(t);

  const resultado = await reconciliarCobranca(
    admin,
    criarCobranca()
  );

  assert.equal(resultado.estado, "erro");
  assert.equal(consultas.length, 0);
  assert.equal(encerramentos(chamadas).length, 1);
});


test("06 - Valor divergente nao finalizado", async (t) => {

  const { admin, chamadas } = criarAdmin();

  simularAPI(t, [
    criarOrder({
      total_amount: "0.01",
    }),
  ]);

  const resultado = await reconciliarCobranca(
    admin,
    criarCobranca()
  );

  assert.equal(resultado.estado, "erro");
  assert.equal(finalizacoes(chamadas).length, 0);
  assert.equal(encerramentos(chamadas).length, 1);
});


test("07 - Recuperacao por referencia externa", async (t) => {

  const { admin, chamadas } = criarAdmin();

  const consultas = simularAPI(t, [
    {
      data: [{
        id: "ORD-TESTE-001",
        external_reference: REFERENCIA,
      }],
      paging: { total: 1 },
    },
    criarOrder(),
  ]);

  const resultado = await reconciliarCobranca(
    admin,
    criarCobranca({
      order_id: null,
    })
  );

  assert.equal(resultado.estado, "aprovado");
  assert.equal(consultas.length, 2);
  assert.equal(finalizacoes(chamadas).length, 1);
});


test("08 - Cobranca nao encontrada permanece pendente", async (t) => {

  const { admin, chamadas } = criarAdmin();

  const consultas = simularAPI(t, [
    {
      data: [],
      paging: { total: 0 },
    },
  ]);

  const resultado = await reconciliarCobranca(
    admin,
    criarCobranca({
      order_id: null,
    })
  );

  assert.equal(
    resultado.estado,
    "nao_encontrado"
  );

  assert.equal(consultas.length, 1);
  assert.equal(finalizacoes(chamadas).length, 0);

  assert.equal(
    encerramentos(chamadas)[0].parametros.p_resultado,
    "nao_encontrado"
  );
});


test("09 - Resultado ambiguo nao finalizado", async (t) => {

  const { admin, chamadas } = criarAdmin();

  simularAPI(t, [
    {
      data: [
        {
          id: "ORD-TESTE-001",
          external_reference: REFERENCIA,
        },
        {
          id: "ORD-TESTE-002",
          external_reference: REFERENCIA,
        },
      ],
      paging: { total: 2 },
    },
  ]);

  const resultado = await reconciliarCobranca(
    admin,
    criarCobranca({
      order_id: null,
    })
  );

  assert.equal(resultado.estado, "ambiguo");
  assert.equal(finalizacoes(chamadas).length, 0);

  assert.equal(
    encerramentos(chamadas)[0].parametros.p_resultado,
    "ambiguo"
  );
});


test("10 - Erro na finalizacao financeira tratado", async (t) => {

  const { admin, chamadas } = criarAdmin({
    erroFinalizacao: {
      message: "Erro simulado",
    },
  });

  simularAPI(t, [criarOrder()]);

  const resultado = await reconciliarCobranca(
    admin,
    criarCobranca()
  );

  assert.equal(resultado.estado, "erro");
  assert.equal(finalizacoes(chamadas).length, 1);
  assert.equal(encerramentos(chamadas).length, 1);
});


test("11 - Referencia invalida bloqueada", async (t) => {

  const { admin, chamadas } = criarAdmin();

  const consultas = simularAPI(t);

  const resultado = await reconciliarCobranca(
    admin,
    criarCobranca({
      referencia_externa: "pedido-999",
    })
  );

  assert.equal(resultado.estado, "erro");
  assert.equal(consultas.length, 0);
  assert.equal(finalizacoes(chamadas).length, 0);
  assert.equal(encerramentos(chamadas).length, 1);

  assert.equal(
    chamadas.filter(
      (item) => item.tipo === "consulta-conta"
    ).length,
    0
  );
});


test("12 - Limite de processamento invalidado", async () => {

  const { admin, chamadas } = criarAdmin();

  for (const limite of [0, -1, 21, 1.5]) {

    await assert.rejects(
      () => executarReconciliacao(admin, limite)
    );

  }

  assert.equal(chamadas.length, 0);
});


test("13 - Nenhuma pendencia disponivel", async (t) => {

  const { admin, chamadas } = criarAdmin();

  const consultas = simularAPI(t);

  const resultados = await executarReconciliacao(
    admin,
    10
  );

  assert.deepEqual(resultados, []);
  assert.equal(consultas.length, 0);
  assert.equal(reservas(chamadas).length, 1);
});


test("14 - Processamento de lote financeiro", async (t) => {

  const { admin, chamadas } = criarAdmin({
    pendencias: [criarCobranca()],
  });

  simularAPI(t, [criarOrder()]);

  const resultados = await executarReconciliacao(
    admin,
    10
  );

  assert.equal(resultados.length, 1);
  assert.equal(resultados[0].estado, "aprovado");
  assert.equal(finalizacoes(chamadas).length, 1);

  assert.equal(
    reservas(chamadas)[0].parametros.p_limite,
    10
  );
});


test("15 - Pagamento indefinido nao considerado aprovado", async (t) => {

  const { admin, chamadas } = criarAdmin();

  const order = criarOrder();

  order.status = "processing";

  order.transactions.payments[0].status =
    "processing";

  simularAPI(t, [order]);

  const resultado = await reconciliarCobranca(
    admin,
    criarCobranca()
  );

  assert.equal(resultado.estado, "indefinido");

  assert.equal(
    finalizacoes(chamadas)[0].parametros.p_estado,
    "indefinido"
  );

  assert.equal(encerramentos(chamadas).length, 0);
});


// NOVOS TESTES DE SEGURANCA DAS RESERVAS


test("16 - Reserva expirada bloqueada", async (t) => {

  const { admin, chamadas } = criarAdmin();

  const consultas = simularAPI(t);

  const resultado = await reconciliarCobranca(
    admin,
    criarCobranca({
      bloqueado_ate:
        new Date(Date.now() - 1000).toISOString(),
    })
  );

  assert.equal(resultado.estado, "erro");
  assert.equal(consultas.length, 0);
  assert.equal(chamadas.length, 0);
});


test("17 - Identificador de reserva invalido", async (t) => {

  const { admin, chamadas } = criarAdmin();

  const consultas = simularAPI(t);

  const resultado = await reconciliarCobranca(
    admin,
    criarCobranca({
      bloqueio_id: "invalido",
    })
  );

  assert.equal(resultado.estado, "erro");
  assert.equal(consultas.length, 0);
  assert.equal(chamadas.length, 0);
});


test("18 - Reserva financeira ausente", async (t) => {

  const { admin, chamadas } = criarAdmin();

  const consultas = simularAPI(t);

  const resultado = await reconciliarCobranca(
    admin,
    criarCobranca({
      bloqueio_id: null,
      bloqueado_ate: null,
    })
  );

  assert.equal(resultado.estado, "erro");
  assert.equal(consultas.length, 0);
  assert.equal(chamadas.length, 0);
});


test("19 - Data de expiracao invalida bloqueada", async (t) => {

  const { admin, chamadas } = criarAdmin();

  const consultas = simularAPI(t);

  const resultado = await reconciliarCobranca(
    admin,
    criarCobranca({
      bloqueado_ate: "data-invalida",
    })
  );

  assert.equal(resultado.estado, "erro");
  assert.equal(consultas.length, 0);
  assert.equal(chamadas.length, 0);
});


test("20 - Numero de ciclos invalido bloqueado", async (t) => {

  const { admin, chamadas } = criarAdmin();

  const consultas = simularAPI(t);

  for (const numero of [0, -1, 21, 1.5, null]) {

    const resultado = await reconciliarCobranca(
      admin,
      criarCobranca({
        numero_tentativa: numero,
      })
    );

    assert.equal(resultado.estado, "erro");
  }

  assert.equal(consultas.length, 0);
  assert.equal(chamadas.length, 0);
});


test("21 - Finalizacao vinculada ao bloqueio original", async (t) => {

  const { admin, chamadas } = criarAdmin();

  simularAPI(t, [criarOrder()]);

  const resultado = await reconciliarCobranca(
    admin,
    criarCobranca()
  );

  assert.equal(resultado.estado, "aprovado");

  const parametros =
    finalizacoes(chamadas)[0].parametros;

  assert.equal(
    parametros.p_tentativa_id,
    UUID
  );

  assert.equal(
    parametros.p_bloqueio_id,
    BLOQUEIO
  );

  assert.equal(
    parametros.p_order_id,
    "ORD-TESTE-001"
  );
});


test("22 - Encerramento vinculado ao bloqueio original", async (t) => {

  const { admin, chamadas } = criarAdmin();

  simularAPI(t, [
    {
      data: [],
      paging: { total: 0 },
    },
  ]);

  await reconciliarCobranca(
    admin,
    criarCobranca({
      order_id: null,
    })
  );

  const parametros =
    encerramentos(chamadas)[0].parametros;

  assert.equal(
    parametros.p_tentativa_id,
    UUID
  );

  assert.equal(
    parametros.p_bloqueio_id,
    BLOQUEIO
  );

  assert.equal(
    parametros.p_resultado,
    "nao_encontrado"
  );
});


test("23 - Falha no encerramento da reserva tratada", async (t) => {

  const { admin } = criarAdmin({
    erroEncerramento: {
      message: "Falha simulada",
    },
  });

  simularAPI(t, [
    {
      data: [],
      paging: { total: 0 },
    },
  ]);

  const resultado = await reconciliarCobranca(
    admin,
    criarCobranca({
      order_id: null,
    })
  );

  assert.equal(resultado.estado, "erro");

  assert.equal(
    resultado.motivo,
    "Falha no encerramento da reserva."
  );
});


test("24 - Aprovacao registrada pelo webhook prevalece", async (t) => {

  const { admin, chamadas } = criarAdmin({
    estadoFinanceiro: "aprovado",
  });

  simularAPI(t, [
    {
      data: [],
      paging: { total: 0 },
    },
  ]);

  const resultado = await reconciliarCobranca(
    admin,
    criarCobranca({
      order_id: null,
    })
  );

  assert.equal(resultado.estado, "aprovado");
  assert.equal(finalizacoes(chamadas).length, 0);
  assert.equal(encerramentos(chamadas).length, 1);
});


test("25 - Recusa registrada pelo webhook prevalece", async (t) => {

  const { admin, chamadas } = criarAdmin({
    estadoFinanceiro: "recusado",
  });

  simularAPI(t, [
    {
      data: [],
      paging: { total: 0 },
    },
  ]);

  const resultado = await reconciliarCobranca(
    admin,
    criarCobranca({
      order_id: null,
    })
  );

  assert.equal(resultado.estado, "recusado");
  assert.equal(finalizacoes(chamadas).length, 0);
});


test("26 - Finalizacao sem sucesso nao considerada aprovada", async (t) => {

  const { admin, chamadas } = criarAdmin({
    sucessoFinalizacao: false,
  });

  simularAPI(t, [criarOrder()]);

  const resultado = await reconciliarCobranca(
    admin,
    criarCobranca()
  );

  assert.equal(resultado.estado, "erro");
  assert.equal(finalizacoes(chamadas).length, 1);
  assert.equal(encerramentos(chamadas).length, 1);
});


test("27 - Falha na reserva do lote interrompe processamento", async (t) => {

  const { admin, chamadas } = criarAdmin({
    erroReserva: {
      message: "Falha simulada",
    },
  });

  const consultas = simularAPI(t);

  await assert.rejects(
    () => executarReconciliacao(admin, 10),
    /Falha ao reservar cobrancas pendentes/
  );

  assert.equal(consultas.length, 0);
  assert.equal(finalizacoes(chamadas).length, 0);
});


test("28 - Consulta externa com falha encerra reserva", async (t) => {

  const { admin, chamadas } = criarAdmin();

  t.mock.method(
    globalThis,
    "fetch",
    async () => {
      throw new Error("Falha de conexao.");
    }
  );

  const resultado = await reconciliarCobranca(
    admin,
    criarCobranca()
  );

  assert.equal(resultado.estado, "erro");
  assert.equal(finalizacoes(chamadas).length, 0);

  assert.equal(
    encerramentos(chamadas)[0].parametros.p_resultado,
    "erro"
  );
});


test("29 - Credencial com data invalida bloqueada", async (t) => {

  const { admin, chamadas } = criarAdmin({
    conta: criarConta({
      expires_at: "data-invalida",
    }),
  });

  const consultas = simularAPI(t);

  const resultado = await reconciliarCobranca(
    admin,
    criarCobranca()
  );

  assert.equal(resultado.estado, "erro");
  assert.equal(consultas.length, 0);
  assert.equal(encerramentos(chamadas).length, 1);
});


test("30 - Lote preserva bloqueios individuais", async (t) => {

  const segundaTentativa =
    "550e8400-e29b-41d4-a716-446655440002";

  const segundoBloqueio =
    "550e8400-e29b-41d4-a716-446655440003";

  const segundaReferencia =
    `lojas-ai-${segundaTentativa}`;

  const { admin, chamadas } = criarAdmin({
    pendencias: [
      criarCobranca(),

      criarCobranca({
        tentativa_id: segundaTentativa,
        pedido_id: 124,
        bloqueio_id: segundoBloqueio,
        referencia_externa: segundaReferencia,
        order_id: "ORD-TESTE-002",
      }),
    ],
  });

  simularAPI(t, [
    criarOrder(),

    criarOrder({
      id: "ORD-TESTE-002",
      external_reference: segundaReferencia,
    }),
  ]);

  const resultados = await executarReconciliacao(
    admin,
    10
  );

  assert.equal(resultados.length, 2);

  assert.equal(
    resultados[0].estado,
    "aprovado"
  );

  assert.equal(
    resultados[1].estado,
    "aprovado"
  );

  const registros = finalizacoes(chamadas);

  assert.equal(registros.length, 2);

  assert.equal(
    registros[0].parametros.p_bloqueio_id,
    BLOQUEIO
  );

  assert.equal(
    registros[1].parametros.p_bloqueio_id,
    segundoBloqueio
  );

  assert.equal(
    registros[1].parametros.p_tentativa_id,
    segundaTentativa
  );
});