import "server-only";
import { referenciaFinanceiraValida } from "./referencia";

const API = "https://api.mercadopago.com";

export class ErroConsultaMercadoPago extends Error {
  constructor(
    public readonly status: number
  ) {
    super(`Consulta Mercado Pago falhou: HTTP ${status}`);
    this.name = "ErroConsultaMercadoPago";
  }
}

async function consultar(
  url: URL,
  accessToken: string
): Promise<unknown> {

  if (!accessToken.trim()) {
    throw new Error("Credencial financeira ausente.");
  }

  const resposta = await fetch(url, {
    method: "GET",

    headers: {
      Authorization: `Bearer ${accessToken}`,
      Accept: "application/json",
    },

    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(8000),
  });

  if (!resposta.ok) {
    throw new ErroConsultaMercadoPago(
      resposta.status
    );
  }

  const dados: unknown = await resposta.json();

  return dados;
}

export async function consultarOrder(
  accessToken: string,
  orderId: string
): Promise<unknown> {

  if (
    !/^[a-zA-Z0-9_-]{1,200}$/.test(orderId)
  ) {
    throw new Error("Identificador financeiro invalido.");
  }

  const url = new URL(
    `/v1/orders/${encodeURIComponent(orderId)}`,
    API
  );

  return consultar(url, accessToken);
}

export async function pesquisarOrders(
  accessToken: string,
  referenciaExterna: string,
  criadoEm: string
): Promise<unknown> {

  if (
    !referenciaFinanceiraValida(
      referenciaExterna
    )
  ) {
    throw new Error("Referencia externa invalida.");
  }

  const criado = new Date(criadoEm);

  if (
    !Number.isFinite(criado.getTime()) ||
    criado.getTime() > Date.now()
  ) {
    throw new Error("Data de criacao invalida.");
  }

  const inicio = new Date(
    criado.getTime() - 10 * 60 * 1000
  );

  const fim = new Date();

  const url = new URL("/v1/orders", API);

  url.searchParams.set(
    "external_reference",
    referenciaExterna
  );

  url.searchParams.set(
    "begin_date",
    inicio.toISOString()
  );

  url.searchParams.set(
    "end_date",
    fim.toISOString()
  );

  url.searchParams.set("type", "online");
  url.searchParams.set("page", "1");
  url.searchParams.set("page_size", "20");
  url.searchParams.set("sort_by", "created_date");
  url.searchParams.set("sort_order", "desc");

  return consultar(url, accessToken);
}