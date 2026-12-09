"use client";

import { useEffect, useState } from "react";

export type StatusPedido =
  | "novo"
  | "aguardando_pagamento"
  | "pagamento_recusado"
  | "em_preparo"
  | "saiu_para_entrega"
  | "concluido"
  | "cancelado";

export type Pedido = {
  id: number;
  loja_id: number;
  status: StatusPedido;
  tipo_entrega: "entrega" | "retirada";
  forma_pagamento: string;
  subtotal: number;
  taxa_entrega: number;
  total: number;
  criado_em: string;
  atualizado_em: string | null;
  pago_em: string | null;
  pedido_itens: {
    id: number;
    nome: string;
    preco: number;
    quantidade: number;
    subtotal: number;
  }[];
};

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function useAcompanhamento(pedidoId: number) {
  const idValido = Number.isSafeInteger(pedidoId) && pedidoId > 0;
  const [pedido, setPedido] = useState<Pedido | null>(null);
  const [carregando, setCarregando] = useState(idValido);
  const [conectado, setConectado] = useState(false);
  const [mensagem, setMensagem] = useState("Pedido não encontrado.");

  useEffect(() => {
    if (!idValido) return;

    const controller = new AbortController();
    let timer: number | undefined;
    let statusAnterior: StatusPedido | undefined;
    const token = new URLSearchParams(window.location.hash.slice(1)).get("token");

    const carregar = async () => {
      if (controller.signal.aborted) return;
      if (!token || !UUID_V4.test(token)) {
        setPedido(null);
        setMensagem("Link de acompanhamento inválido ou incompleto.");
        setCarregando(false);
        return;
      }

      let continuar = true;
      const timeout = AbortSignal.timeout(15000);
      try {
        const resposta = await fetch("/api/pedidos/acompanhar", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ pedidoId, tokenPublico: token }),
          cache: "no-store",
          referrerPolicy: "no-referrer",
          signal: AbortSignal.any([controller.signal, timeout]),
        });
        if (controller.signal.aborted) return;
        if (resposta.status === 400 || resposta.status === 404) {
          continuar = false;
          setPedido(null);
          setMensagem("Pedido não encontrado ou link inválido.");
          setConectado(false);
          return;
        }
        if (!resposta.ok) throw new Error("Consulta indisponível");
        const dados = await resposta.json() as { sucesso?: boolean; pedido?: Pedido };
        if (controller.signal.aborted) return;
        if (!dados.sucesso || !dados.pedido || dados.pedido.id !== pedidoId || !Array.isArray(dados.pedido.pedido_itens)) {
          throw new Error("Resposta inválida");
        }
        const atual = dados.pedido;
        if (statusAnterior && statusAnterior !== atual.status && "vibrate" in navigator) {
          try { navigator.vibrate([150, 80, 150]); } catch { /* Opcional. */ }
        }
        statusAnterior = atual.status;
        setPedido(atual);
        setConectado(true);
      } catch {
        if (controller.signal.aborted) return;
        setConectado(false);
        setMensagem("Consulta indisponível. Tentando novamente...");
      } finally {
        if (!controller.signal.aborted) {
          setCarregando(false);
          if (continuar) timer = window.setTimeout(() => void carregar(), 10000);
        }
      }
    };

    timer = window.setTimeout(() => void carregar(), 0);
    const atualizarLink = () => window.location.reload();
    window.addEventListener("hashchange", atualizarLink);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
      window.removeEventListener("hashchange", atualizarLink);
    };
  }, [pedidoId, idValido]);

  return { pedido, carregando, conectado, mensagem, idValido };
}
