import "server-only";

import {
  createHmac,
  timingSafeEqual,
} from "node:crypto";

type DadosAssinatura = {
  xSignature: string | null;
  xRequestId: string | null;
  dataId: string | null;
  secret: string;
  agoraMs?: number;
  toleranciaMs?: number;
};

export function validarAssinaturaWebhook({
  xSignature,
  xRequestId,
  dataId,
  secret,
  agoraMs = Date.now(),
  toleranciaMs = 5 * 60 * 1000,
}: DadosAssinatura): boolean {

  if (
    !xSignature ||
    !xRequestId ||
    !dataId ||
    !secret
  ) {
    return false;
  }

  if (
    !Number.isSafeInteger(agoraMs) ||
    !Number.isSafeInteger(toleranciaMs) ||
    toleranciaMs <= 0
  ) {
    return false;
  }

  if (
    xSignature.length > 1024 ||
    !/^[a-zA-Z0-9_-]{1,200}$/.test(dataId) ||
    !/^[a-zA-Z0-9_-]{1,200}$/.test(xRequestId)
  ) {
    return false;
  }

  const partes = new Map<string, string>();

  for (const parte of xSignature.split(",")) {
    const indice = parte.indexOf("=");

    if (indice <= 0) {
      return false;
    }

    const chave = parte.slice(0, indice).trim();
    const valor = parte.slice(indice + 1).trim();

    if (partes.has(chave)) {
      return false;
    }

    partes.set(chave, valor);
  }

  const ts = partes.get("ts");
  const v1 = partes.get("v1");

  if (
    !ts ||
    !v1 ||
    !/^\d{10}$|^\d{13}$/.test(ts) ||
    !/^[a-fA-F0-9]{64}$/.test(v1)
  ) {
    return false;
  }

  const timestamp = Number(ts);

  const timestampMs =
    ts.length === 10
      ? timestamp * 1000
      : timestamp;

  if (
    !Number.isSafeInteger(timestampMs) ||
    Math.abs(agoraMs - timestampMs) > toleranciaMs
  ) {
    return false;
  }

  const manifest =
    `id:${dataId.toLowerCase()};` +
    `request-id:${xRequestId};` +
    `ts:${ts};`;

  const esperado = createHmac(
    "sha256",
    secret
  )
    .update(manifest)
    .digest();

  const recebido = Buffer.from(v1, "hex");

  if (recebido.length !== esperado.length) {
    return false;
  }

  return timingSafeEqual(
    recebido,
    esperado
  );
}