import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { carregarModulo } from "./carregar-modulo.mjs";


const { validarAssinaturaWebhook } = await carregarModulo("assinatura");

const SECRET = "segredo-ficticio-exclusivo-testes";

const AGORA = 1796256000000;

const DATA_ID = "ord-teste-001";

const REQUEST_ID = "request-teste-001";

function criarAssinatura({
  dataId = DATA_ID,
  requestId = REQUEST_ID,
  secret = SECRET,
  timestamp = String(Math.floor(AGORA / 1000)),
} = {}) {

  const manifest =
    `id:${dataId.toLowerCase()};` +
    `request-id:${requestId};` +
    `ts:${timestamp};`;

  const hash = createHmac("sha256", secret)
    .update(manifest)
    .digest("hex");

  return `ts=${timestamp},v1=${hash}`;
}

function criarDados(alteracoes = {}) {
  return {
    xSignature: criarAssinatura(),
    xRequestId: REQUEST_ID,
    dataId: DATA_ID,
    secret: SECRET,
    agoraMs: AGORA,
    ...alteracoes,
  };
}

test("01 - Assinatura valida", () => {
  assert.equal(
    validarAssinaturaWebhook(criarDados()),
    true
  );
});

test("02 - Segredo incorreto", () => {
  assert.equal(
    validarAssinaturaWebhook(
      criarDados({ secret: "segredo-incorreto" })
    ),
    false
  );
});

test("03 - Identificador da Order adulterado", () => {
  assert.equal(
    validarAssinaturaWebhook(
      criarDados({ dataId: "ord-adulterada" })
    ),
    false
  );
});

test("04 - Request ID adulterado", () => {
  assert.equal(
    validarAssinaturaWebhook(
      criarDados({ xRequestId: "request-adulterado" })
    ),
    false
  );
});

test("05 - Assinatura ausente", () => {
  assert.equal(
    validarAssinaturaWebhook(
      criarDados({ xSignature: null })
    ),
    false
  );
});

test("06 - Request ID ausente", () => {
  assert.equal(
    validarAssinaturaWebhook(
      criarDados({ xRequestId: null })
    ),
    false
  );
});

test("07 - Identificador da Order ausente", () => {
  assert.equal(
    validarAssinaturaWebhook(
      criarDados({ dataId: null })
    ),
    false
  );
});

test("08 - Timestamp expirado", () => {
  const timestamp = String(
    Math.floor((AGORA - 600000) / 1000)
  );

  assert.equal(
    validarAssinaturaWebhook(
      criarDados({
        xSignature: criarAssinatura({ timestamp }),
      })
    ),
    false
  );
});

test("09 - Timestamp excessivamente futuro", () => {
  const timestamp = String(
    Math.floor((AGORA + 600000) / 1000)
  );

  assert.equal(
    validarAssinaturaWebhook(
      criarDados({
        xSignature: criarAssinatura({ timestamp }),
      })
    ),
    false
  );
});

test("10 - Timestamp em milissegundos", () => {
  assert.equal(
    validarAssinaturaWebhook(
      criarDados({
        xSignature: criarAssinatura({
          timestamp: String(AGORA),
        }),
      })
    ),
    true
  );
});

test("11 - Hash hexadecimal invalido", () => {
  assert.equal(
    validarAssinaturaWebhook(
      criarDados({
        xSignature: `ts=${Math.floor(AGORA / 1000)},v1=${"z".repeat(64)}`,
      })
    ),
    false
  );
});

test("12 - Hash com comprimento incorreto", () => {
  assert.equal(
    validarAssinaturaWebhook(
      criarDados({
        xSignature: `ts=${Math.floor(AGORA / 1000)},v1=1234`,
      })
    ),
    false
  );
});

test("13 - Campos duplicados na assinatura", () => {
  assert.equal(
    validarAssinaturaWebhook(
      criarDados({
        xSignature: criarAssinatura() + ",v1=1234",
      })
    ),
    false
  );
});

test("14 - Identificador com caracteres invalidos", () => {
  assert.equal(
    validarAssinaturaWebhook(
      criarDados({
        dataId: "ord;request-id:adulterado",
      })
    ),
    false
  );
});

test("15 - Normalizacao de letras maiusculas", () => {
  assert.equal(
    validarAssinaturaWebhook(
      criarDados({
        dataId: DATA_ID.toUpperCase(),
      })
    ),
    true
  );
});