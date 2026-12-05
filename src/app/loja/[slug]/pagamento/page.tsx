"use client";

import Link from "next/link";

import {
  ArrowLeft,
  Check,
  Copy,
  CreditCard,
  MapPin,
  MessageCircle,
  QrCode,
  ShoppingBag,
  ShieldCheck,
} from "lucide-react";

import {
  QRCodeSVG,
} from "qrcode.react";

import {
  useMemo,
  useRef,
  useState,
} from "react";

import {
  useRouter,
} from "next/navigation";

import {
  useCart,
} from "@/context/CartContext";

import {
  useStore,
} from "@/context/StoreContext";

import {
  gerarPix,
} from "@/lib/pix";

import MercadoPagoCard from "@/components/MercadoPagoCard";

type FormaPagamento =
  | "pix"
  | "cartao";

type PedidoPix = {
  pedidoId: number;
  tokenPublico: string;
  subtotal: number;
  taxaEntrega: number;
  total: number;
  itens: { id: number; nome: string; preco: number; quantidade: number; subtotal: number }[];
};

type PagamentoAprovado = {
  pedidoId: number;
  tokenPublico: string;

  orderId:
    string | null;

  status:
    string | null;

  statusDetail:
    string | null;
};

function normalizarWhatsApp(
  telefone: string
) {
  let numeros =
    telefone.replace(
      /\D/g,
      ""
    );

  if (
    numeros.length === 10 ||
    numeros.length === 11
  ) {
    numeros =
      `55${numeros}`;
  }

  return numeros;
}

export default function PagamentoPage() {
  const {
    itens,
    valorTotal,
    dadosCheckout,
  } = useCart();

  const {
    loja,
  } = useStore();

  const router =
    useRouter();

  const [
    copiado,
    setCopiado,
  ] = useState(false);

  const [
    salvandoPedido,
    setSalvandoPedido,
  ] = useState(false);

  const [
    formaPreferida,
    setFormaPagamento,
  ] =
    useState<FormaPagamento>(
      "pix"
    );

  const [
    pagamentoCartaoConcluido,
    setPagamentoCartaoConcluido,
  ] = useState(false);

  const [registroPix, setRegistroPix] = useState<{ assinatura: string; pedido: PedidoPix } | null>(null);
  const registroPixEmAndamento = useRef<Promise<PedidoPix> | null>(null);
  const chavesPix = useRef(new Map<string, string>());

  const payloadPix = {
    lojaId: loja?.id,
    itens: itens.map(({ id, quantidade }) => ({ id, quantidade })).sort((a, b) => a.id - b.id),
    clienteNome: dadosCheckout.clienteNome.trim(),
    clienteTelefone: dadosCheckout.clienteTelefone.replace(/\D/g, ""),
    tipoEntrega: dadosCheckout.tipoEntrega,
    rua: dadosCheckout.tipoEntrega === "entrega" ? dadosCheckout.rua.trim() : "",
    numero: dadosCheckout.tipoEntrega === "entrega" ? dadosCheckout.numero.trim() : "",
    bairro: dadosCheckout.tipoEntrega === "entrega" ? dadosCheckout.bairro.trim() : "",
    complemento: dadosCheckout.tipoEntrega === "entrega" ? dadosCheckout.complemento.trim() : "",
  };
  const assinaturaPix = JSON.stringify(payloadPix);
  const pedidoPix = registroPix?.assinatura === assinaturaPix ? registroPix.pedido : null;
  const pedidoPixId = pedidoPix?.pedidoId ?? null;

  /*
   * ==========================================
   * FORMAS DE PAGAMENTO
   * ==========================================
   */

  const pixDisponivel =
    loja?.aceita_pix !==
      false &&
    Boolean(
      loja?.chave_pix
    );

const cartaoDisponivel =
  Boolean(
    loja?.aceita_cartao
  ) &&
  Boolean(
    loja?.mercado_pago_conectado
  );

  const formaPagamento: FormaPagamento =
    !pixDisponivel && cartaoDisponivel
      ? "cartao"
      : pixDisponivel && !cartaoDisponivel
        ? "pix"
        : formaPreferida;

  /*
   * ==========================================
   * ENTREGA
   * ==========================================
   */

  const taxaACombinar =
    dadosCheckout.tipoEntrega ===
      "entrega" &&
    (
      loja?.taxa_entrega_a_combinar ??
      false
    );

  const pixOficial = formaPagamento === "pix" ? pedidoPix : null;
  const taxaEntrega = pixOficial?.taxaEntrega ?? (
    dadosCheckout.tipoEntrega === "entrega" && !taxaACombinar
      ? dadosCheckout.taxaEntrega : 0
  );
  const total = pixOficial?.total ?? (valorTotal + taxaEntrega);
  const itensResumo = pixOficial?.itens ?? itens.map((item) => ({
    ...item, subtotal: item.preco * item.quantidade,
  }));

  /*
   * ==========================================
   * LOJA
   * ==========================================
   */

  const nomeLoja =
    loja?.nome ||
    "Sua loja";

  const chavePix =
    loja?.chave_pix ||
    "";

  const whatsappLoja =
    normalizarWhatsApp(
      loja?.whatsapp ||
        ""
    );

  /*
   * ==========================================
   * FORMATAR PREÇO
   * ==========================================
   */

  const formatarPreco = (
    valor: number
  ) =>
    valor.toLocaleString(
      "pt-BR",
      {
        style:
          "currency",

        currency:
          "BRL",
      }
    );

  /*
   * ==========================================
   * ENDEREÇO
   * ==========================================
   */

  const enderecoCliente =
    useMemo(() => {
      if (
        dadosCheckout.tipoEntrega !==
        "entrega"
      ) {
        return "";
      }

      return [
        dadosCheckout.rua,
        dadosCheckout.numero,
        dadosCheckout.bairro,
        loja?.cidade,
        loja?.estado,
      ]
        .filter(Boolean)
        .join(", ");
    }, [
      dadosCheckout,
      loja?.cidade,
      loja?.estado,
    ]);

  const linkMapsCliente =
    useMemo(() => {
      if (
        !enderecoCliente
      ) {
        return "";
      }

      return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
        enderecoCliente
      )}`;
    }, [
      enderecoCliente,
    ]);

  /*
   * ==========================================
   * PIX
   * ==========================================
   */

  const cidadePix = loja?.cidade || "BRASIL";

  const pixCopiaECola =
    useMemo(() => {
      if (
        !pixDisponivel ||
        !chavePix ||
        total <= 0
      ) {
        return "";
      }

      try {
        return gerarPix({
          chave:
            chavePix,

          nome:
            nomeLoja
              .toUpperCase()
              .normalize(
                "NFD"
              )
              .replace(
                /[\u0300-\u036f]/g,
                ""
              )
              .slice(
                0,
                25
              ),

          cidade: cidadePix
            .toUpperCase()
            .normalize(
              "NFD"
            )
            .replace(
              /[\u0300-\u036f]/g,
              ""
            )
            .slice(
              0,
              15
            ),

          valor:
            total,

          descricao:
            "PEDIDO ONLINE",
        });
      } catch (
        error
      ) {
        console.error(
          "Erro ao gerar Pix:",
          error
        );

        return "";
      }
    }, [
      pixDisponivel,
      chavePix,
      nomeLoja,
      cidadePix,
      total,
    ]);

  const copiarPix =
    async () => {
      if (
        !pixCopiaECola
      ) {
        alert(
          "A loja ainda não configurou uma chave Pix válida."
        );

        return;
      }

      try {
        await navigator.clipboard.writeText(
          pixCopiaECola
        );

        setCopiado(
          true
        );

        setTimeout(
          () => {
            setCopiado(
              false
            );
          },
          2000
        );
      } catch {
        alert(
          "Não foi possível copiar o código Pix."
        );
      }
    };

  /*
   * ==========================================
   * MENSAGEM WHATSAPP
   * ==========================================
   */

  const criarMensagemWhatsApp = (
    pedidoId: number,
    pagamento:
      FormaPagamento,
    oficial?: PedidoPix
  ) => {
    const taxaMensagem = oficial?.taxaEntrega ?? taxaEntrega;
    const produtos =
      (oficial?.itens ?? itensResumo)
        .map(
          (
            item
          ) =>
            `• ${item.quantidade}x ${item.nome}
  ${formatarPreco(
    item.subtotal
  )}`
        )
        .join(
          "\n\n"
        );

    let recebimento =
      "";

    if (
      dadosCheckout.tipoEntrega ===
      "entrega"
    ) {
      recebimento = `🛵 *ENTREGA*

📍 ${dadosCheckout.rua}, ${dadosCheckout.numero}
${dadosCheckout.bairro}${
        dadosCheckout.complemento
          ? `\nComplemento: ${dadosCheckout.complemento}`
          : ""
      }

🗺️ Localização:
${linkMapsCliente}`;
    } else {
      recebimento = `🏪 *RETIRADA NO LOCAL*

${[
  loja?.endereco,
  loja?.numero,
  loja?.bairro,
  loja?.cidade,
  loja?.estado,
]
  .filter(Boolean)
  .join(", ")}`;
    }

    const textoEntrega =
      dadosCheckout.tipoEntrega ===
      "entrega"
        ? taxaACombinar
          ? "Entrega: A combinar"
          : taxaMensagem === 0
            ? "Entrega: Grátis"
            : `Entrega: ${formatarPreco(
                taxaMensagem
              )}`
        : "Retirada: Grátis";

    const avisoTaxa =
      taxaACombinar
        ? "\n\n⚠️ A taxa de entrega será combinada com a loja."
        : "";

    const textoPagamento =
      pagamento ===
      "cartao"
        ? "Cartão de crédito — pago online"
        : "Pix";

    return `Olá! Gostaria de confirmar meu pedido na *${nomeLoja}*.

🧾 *PEDIDO #${pedidoId}*

👤 *CLIENTE*
${dadosCheckout.clienteNome}

📱 ${dadosCheckout.clienteTelefone}

━━━━━━━━━━━━━━

${produtos}

━━━━━━━━━━━━━━

${recebimento}

━━━━━━━━━━━━━━

💰 *RESUMO*

Subtotal: ${formatarPreco(
      oficial?.subtotal ?? valorTotal
    )}

${textoEntrega}

*Total: ${formatarPreco(
      oficial?.total ?? total
    )}*${avisoTaxa}

💳 Pagamento: ${textoPagamento}

✅ Pedido enviado para confirmação.`;
  };

  /*
   * ==========================================
   * ABRIR WHATSAPP
   * ==========================================
   */

  const enviarWhatsApp =
    (
      pedidoId: number,
      pagamento:
        FormaPagamento
    ) => {
      if (
        !whatsappLoja
      ) {
        return;
      }

      const mensagem =
        criarMensagemWhatsApp(
          pedidoId,
          pagamento
        );

      const linkWhatsApp =
        `https://wa.me/${whatsappLoja}?text=${encodeURIComponent(
          mensagem
        )}`;

      window.open(
        linkWhatsApp,
        "_blank"
      );
    };

  /*
   * ==========================================
   * CARTÃO APROVADO
   * ==========================================
   *
   * O pedido já foi criado pelo backend.
   * Aqui NÃO criamos um segundo pedido.
   * ==========================================
   */

  const pagamentoCartaoAprovado =
    async (
      dados:
        PagamentoAprovado
    ) => {
      if (
        pagamentoCartaoConcluido
      ) {
        return;
      }

      if (!loja) {
        alert(
          "Não foi possível identificar a loja."
        );

        return;
      }

      if (
        !Number.isSafeInteger(dados.pedidoId) ||
        dados.pedidoId <= 0 ||
        typeof dados.tokenPublico !== "string" ||
        !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(dados.tokenPublico)
      ) {
        alert(
          "Pagamento aprovado, mas o pedido não foi identificado."
        );

        return;
      }

      try {
        setPagamentoCartaoConcluido(
          true
        );

        setSalvandoPedido(
          true
        );

        enviarWhatsApp(
          dados.pedidoId,
          "cartao"
        );

        router.push(
          `/loja/${loja.slug}/pedido/${dados.pedidoId}#token=${encodeURIComponent(dados.tokenPublico)}`
        );
      } catch (
        error
      ) {
        console.error(
          "Erro após pagamento aprovado:",
          error
        );

        alert(
          "O pagamento foi aprovado, mas tivemos um problema ao abrir a confirmação. Não tente pagar novamente."
        );
      } finally {
        setSalvandoPedido(
          false
        );
      }
    };

  /*
   * ==========================================
   * REGISTRAR PEDIDO PIX
   * ==========================================
   */

  const registrarPedidoPix = async (): Promise<PedidoPix> => {
    if (!loja) throw new Error("Loja não identificada.");
    if (pedidoPix) return pedidoPix;
    if (registroPixEmAndamento.current) return registroPixEmAndamento.current;

    const registrar = async (): Promise<PedidoPix> => {
      // O hash evita incluir dados pessoais no nome da chave de sessão.
      const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(assinaturaPix));
      const hash = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
      const chaveSessao = `lojas_ai_pix_v2_${hash}`;
      let chave = chavesPix.current.get(assinaturaPix);
      if (!chave) {
        chave = window.sessionStorage.getItem(chaveSessao) || crypto.randomUUID();
        window.sessionStorage.setItem(chaveSessao, chave);
        chavesPix.current.set(assinaturaPix, chave);
      }

      const resposta = await fetch("/api/pedidos/criar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({ ...payloadPix, chaveIdempotencia: chave }),
      });
      const dados = await resposta.json();
      if (!resposta.ok || dados.sucesso !== true) {
        throw new Error(typeof dados.erro === "string" ? dados.erro : "Não foi possível criar o pedido.");
      }
      if (!Number.isSafeInteger(dados.pedidoId) || dados.pedidoId <= 0 ||
          typeof dados.tokenPublico !== "string" ||
          ![dados.subtotal, dados.taxaEntrega, dados.total].every((v) => typeof v === "number" && Number.isFinite(v) && v >= 0) || dados.total <= 0) {
        throw new Error("Resposta inválida do servidor.");
      }
      // A consulta retorna também os nomes e preços efetivamente registrados.
      const consulta = await fetch("/api/pedidos/acompanhar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({ pedidoId: dados.pedidoId, tokenPublico: dados.tokenPublico }),
      });
      const acompanhamento = await consulta.json();
      if (!consulta.ok || acompanhamento.sucesso !== true ||
          acompanhamento.pedido?.id !== dados.pedidoId ||
          acompanhamento.pedido?.loja_id !== loja.id ||
          !Array.isArray(acompanhamento.pedido?.pedido_itens)) {
        throw new Error("Pedido registrado, mas não foi possível consultar o resumo. Tente novamente.");
      }
      const resultado: PedidoPix = {
        pedidoId: dados.pedidoId,
        tokenPublico: dados.tokenPublico,
        subtotal: dados.subtotal,
        taxaEntrega: dados.taxaEntrega,
        total: dados.total,
        itens: acompanhamento.pedido.pedido_itens,
      };
      setRegistroPix({ assinatura: assinaturaPix, pedido: resultado });
      return resultado;
    };
    registroPixEmAndamento.current = registrar();
    try {
      return await registroPixEmAndamento.current;
    } finally {
      registroPixEmAndamento.current = null;
    }
  };

  const prepararPedidoPix = async () => {
    if (salvandoPedido || !loja || !pixDisponivel || !pixCopiaECola ||
        itens.length === 0 || !dadosCheckout.clienteNome.trim() ||
        !dadosCheckout.clienteTelefone.trim()) {
      return;
    }

    try {
      setSalvandoPedido(true);
      await registrarPedidoPix();
    } catch (error) {
      console.error("Erro ao preparar pedido Pix:", error);
      alert(error instanceof Error ? error.message : "Não foi possível registrar o pedido. Tente novamente.");
    } finally {
      setSalvandoPedido(false);
    }
  };

  /*
   * ==========================================
   * CONFIRMAR PIX
   * ==========================================
   */

  const confirmarPedidoPix =
    async () => {
      if (!loja) {
        alert(
          "Não foi possível identificar a loja."
        );

        return;
      }

      if (
        itens.length ===
        0
      ) {
        alert(
          "Seu carrinho está vazio."
        );

        return;
      }

      if (
        !dadosCheckout.clienteNome.trim()
      ) {
        alert(
          "Informe o nome do cliente."
        );

        return;
      }

      if (
        !dadosCheckout.clienteTelefone.trim()
      ) {
        alert(
          "Informe o telefone do cliente."
        );

        return;
      }

      if (
        !pixDisponivel
      ) {
        alert(
          "Pix não está disponível nesta loja."
        );

        return;
      }

      if (
        !whatsappLoja
      ) {
        alert(
          "WhatsApp da loja não configurado."
        );

        return;
      }

      const janelaWhatsApp =
        window.open(
          "",
          "_blank"
        );

      try {
        setSalvandoPedido(
          true
        );

        const oficial = await registrarPedidoPix();
        const pedidoId = oficial.pedidoId;

        const mensagem =
          criarMensagemWhatsApp(
            pedidoId,
            "pix",
            oficial
          );

        const linkWhatsApp =
          `https://wa.me/${whatsappLoja}?text=${encodeURIComponent(
            mensagem
          )}`;

        if (
          janelaWhatsApp
        ) {
          janelaWhatsApp.opener = null;
          janelaWhatsApp.location.href = linkWhatsApp;
        } else {
          alert("Permita a abertura de pop-ups para enviar o pedido à loja. Seu pedido já está registrado.");
          return;
        }

        router.push(
          `/loja/${encodeURIComponent(loja.slug)}/pedido/${pedidoId}#token=${encodeURIComponent(oficial.tokenPublico)}`
        );
      } catch (
        error
      ) {
        console.error(
          "Erro ao confirmar pedido:",
          error
        );

        if (
          janelaWhatsApp &&
          !janelaWhatsApp.closed
        ) {
          janelaWhatsApp.close();
        }

        alert(
          "Não foi possível registrar o pedido. Tente novamente."
        );
      } finally {
        setSalvandoPedido(
          false
        );
      }
    };

  /*
   * ==========================================
   * CARRINHO VAZIO
   * ==========================================
   */

  if (
    itens.length ===
    0
  ) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-zinc-100 px-4">

        <div className="w-full max-w-sm rounded-3xl bg-white p-6 text-center shadow-sm">

          <ShoppingBag
            size={36}
            className="mx-auto text-zinc-300"
          />

          <h1 className="mt-4 text-xl font-bold">
            Seu pedido está vazio
          </h1>

          <Link
            href={`/loja/${loja?.slug}`}
            className="mt-5 flex min-h-14 w-full items-center justify-center rounded-2xl bg-zinc-950 px-5 font-bold !text-white"
          >
            Voltar para a loja
          </Link>

        </div>

      </main>
    );
  }

  return (
    <main
      className={`min-h-screen bg-zinc-100 text-zinc-950 ${
        formaPagamento ===
        "pix"
          ? "pb-32"
          : "pb-8"
      }`}
    >

      {/* HEADER */}

      <header className="sticky top-0 z-40 border-b border-zinc-200 bg-white/95 backdrop-blur">

        <div className="mx-auto flex max-w-md items-center gap-3 px-4 py-3">

          <Link
            href={`/loja/${loja?.slug}/checkout`}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-zinc-100"
          >
            <ArrowLeft
              size={20}
            />
          </Link>

          <div>

            <p className="text-xs text-zinc-500">
              {nomeLoja}
            </p>

            <h1 className="text-lg font-extrabold">
              Pagamento
            </h1>

          </div>

        </div>

      </header>

      <section className="mx-auto max-w-md space-y-3 px-3 py-3">

        {/* TOTAL */}

        <section className="rounded-3xl bg-white p-5 text-center shadow-sm">

          <p className="text-[11px] font-semibold uppercase tracking-wide text-zinc-400">
            {formaPagamento === "pix" && !pedidoPix ? "Total estimado do pedido" : "Total do pedido"}
          </p>

          <h2 className="mt-1 text-3xl font-extrabold">
            {formatarPreco(
              total
            )}
          </h2>

          {taxaACombinar && (
            <p className="mt-2 text-xs font-medium text-amber-700">
              + taxa de entrega a combinar
            </p>
          )}

        </section>

        {/* FORMA DE PAGAMENTO */}

        <section className="rounded-3xl bg-white p-4 shadow-sm">

          <p className="text-[11px] font-semibold uppercase tracking-wide text-zinc-400">
            Forma de pagamento
          </p>

          <h2 className="mt-1 font-extrabold">
            Como você deseja pagar?
          </h2>

          <div className="mt-4 space-y-2">

            {pixDisponivel && (
              <button
                type="button"
                onClick={() =>
                  setFormaPagamento(
                    "pix"
                  )
                }
                disabled={salvandoPedido}
                className={`flex w-full items-center gap-3 rounded-2xl border p-4 text-left transition ${
                  formaPagamento ===
                  "pix"
                    ? "border-blue-500 bg-blue-50"
                    : "border-zinc-200 bg-white"
                }`}
              >

                <div
                  className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${
                    formaPagamento ===
                    "pix"
                      ? "bg-blue-600 !text-white"
                      : "bg-zinc-100 text-zinc-700"
                  }`}
                >
                  <QrCode
                    size={20}
                  />
                </div>

                <div className="min-w-0 flex-1">

                  <p className="font-extrabold">
                    Pix
                  </p>

                  <p className="mt-0.5 text-xs text-zinc-500">
                    Pagamento rápido via QR Code
                  </p>

                </div>

                <div
                  className={`flex h-6 w-6 items-center justify-center rounded-full border ${
                    formaPagamento ===
                    "pix"
                      ? "border-blue-600 bg-blue-600 !text-white"
                      : "border-zinc-300"
                  }`}
                >
                  {formaPagamento ===
                    "pix" && (
                    <Check
                      size={14}
                    />
                  )}
                </div>

              </button>
            )}

            {cartaoDisponivel && (
              <button
                type="button"
                onClick={() =>
                  setFormaPagamento(
                    "cartao"
                  )
                }
                disabled={salvandoPedido || Boolean(pedidoPixId)}
                className={`flex w-full items-center gap-3 rounded-2xl border p-4 text-left transition ${
                  formaPagamento ===
                  "cartao"
                    ? "border-blue-500 bg-blue-50"
                    : "border-zinc-200 bg-white"
                }`}
              >

                <div
                  className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${
                    formaPagamento ===
                    "cartao"
                      ? "bg-blue-600 !text-white"
                      : "bg-zinc-100 text-zinc-700"
                  }`}
                >
                  <CreditCard
                    size={20}
                  />
                </div>

                <div className="min-w-0 flex-1">

                  <div className="flex items-center gap-2">

                    <p className="font-extrabold">
                      Cartão de crédito
                    </p>

                    <ShieldCheck
                      size={15}
                      className="text-green-600"
                    />

                  </div>

                  <p className="mt-0.5 text-xs text-zinc-500">
                    Pagamento seguro pelo Mercado Pago
                  </p>

                </div>

                <div
                  className={`flex h-6 w-6 items-center justify-center rounded-full border ${
                    formaPagamento ===
                    "cartao"
                      ? "border-blue-600 bg-blue-600 !text-white"
                      : "border-zinc-300"
                  }`}
                >
                  {formaPagamento ===
                    "cartao" && (
                    <Check
                      size={14}
                    />
                  )}
                </div>

              </button>
            )}

            {pedidoPixId && cartaoDisponivel && (
              <p className="text-xs text-amber-700">
                Este pedido já foi registrado por Pix. Conclua o pagamento antes de iniciar outro pedido.
              </p>
            )}

            {!pixDisponivel &&
              !cartaoDisponivel && (
              <div className="rounded-2xl bg-red-50 p-4 text-sm font-semibold text-red-700">
                Esta loja ainda não possui uma forma de pagamento disponível.
              </div>
            )}

          </div>

        </section>

        {/* PIX */}

        {formaPagamento ===
          "pix" &&
          pixDisponivel && (
          <section className="rounded-3xl bg-white p-5 text-center shadow-sm">

            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-50 text-blue-600">

              <QrCode
                size={22}
              />

            </div>

            <h2 className="mt-3 font-extrabold">
              Pagamento por Pix
            </h2>

            <div className="mt-3 rounded-2xl bg-amber-50 p-3 text-left text-xs leading-5 text-amber-800">
              {pedidoPixId
                ? `Pedido #${pedidoPixId} registrado. Depois de pagar, volte aqui e toque em “Já paguei — enviar pedido”.`
                : "Prepare seu pedido antes de pagar por Pix."}
            </div>

            {pixCopiaECola && !pedidoPixId ? (
              <button
                type="button"
                onClick={prepararPedidoPix}
                disabled={salvandoPedido || !loja || !dadosCheckout.clienteNome.trim() || !dadosCheckout.clienteTelefone.trim()}
                className="mt-4 flex min-h-12 w-full items-center justify-center rounded-2xl bg-blue-600 px-4 text-sm font-bold !text-white disabled:opacity-50"
              >
                {salvandoPedido ? "Registrando pedido..." : "Preparar pagamento Pix"}
              </button>
            ) : pixCopiaECola ? (
              <>

                <div className="mx-auto mt-4 flex w-fit rounded-3xl bg-white p-2 ring-1 ring-zinc-100">

                  <QRCodeSVG
                    value={
                      pixCopiaECola
                    }
                    size={190}
                    level="M"
                    includeMargin
                  />

                </div>

                <p className="mt-3 text-xs leading-5 text-zinc-500">
                  Escaneie o QR Code com o aplicativo do seu banco.
                </p>

                <button
                  type="button"
                  onClick={
                    copiarPix
                  }
                  className="mt-3 flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-zinc-950 px-4 text-sm font-bold !text-white"
                >
                  {copiado ? (
                    <>
                      <Check
                        size={17}
                      />

                      Código copiado
                    </>
                  ) : (
                    <>
                      <Copy
                        size={17}
                      />

                      Copiar Pix copia e cola
                    </>
                  )}
                </button>

              </>
            ) : (
              <div className="mt-4 rounded-2xl bg-amber-50 p-4 text-sm font-semibold text-amber-800">
                Pix não configurado
              </div>
            )}

          </section>
        )}

        {/* CARTÃO */}

        {formaPagamento ===
          "cartao" &&
          cartaoDisponivel &&
          loja && (
          <section className="rounded-3xl bg-white p-4 shadow-sm">

            <div className="mb-4 flex items-start gap-3">

              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-blue-50 text-blue-600">

                <CreditCard
                  size={22}
                />

              </div>

              <div>

                <h2 className="font-extrabold">
                  Cartão de crédito
                </h2>

                <p className="mt-1 text-xs leading-5 text-zinc-500">
                  Preencha os dados abaixo. O pagamento é processado diretamente pelo Mercado Pago.
                </p>

              </div>

            </div>

            <div className="mb-4 rounded-2xl bg-blue-50 p-4">

              <div className="flex gap-2">

                <ShieldCheck
                  size={18}
                  className="mt-0.5 shrink-0 text-blue-600"
                />

                <div>

                  <p className="text-sm font-bold text-blue-900">
                    Pagamento protegido
                  </p>

                  <p className="mt-1 text-xs leading-5 text-blue-700">
                    A LOJAI não recebe nem armazena o número completo do seu cartão.
                  </p>

                </div>

              </div>

            </div>

            {taxaACombinar ? (
              <div className="rounded-2xl bg-amber-50 p-4 text-sm font-semibold leading-6 text-amber-800">
                Para pagamento online por cartão, a taxa de entrega precisa estar definida antes da cobrança. Escolha retirada ou combine a entrega com a loja.
              </div>
            ) : (
              <MercadoPagoCard
                lojaId={
                  loja.id
                }
                total={
                  total
                }
                itens={
                  itens.map(
                    (
                      item
                    ) => ({
                      id:
                        item.id,

                      quantidade:
                        item.quantidade,
                    })
                  )
                }
                clienteNome={
                  dadosCheckout.clienteNome
                }
                clienteTelefone={
                  dadosCheckout.clienteTelefone
                }
                tipoEntrega={
                  dadosCheckout.tipoEntrega
                }
                rua={
                  dadosCheckout.rua
                }
                numero={
                  dadosCheckout.numero
                }
                bairro={
                  dadosCheckout.bairro
                }
                complemento={
                  dadosCheckout.complemento
                }
                onAprovado={
                  pagamentoCartaoAprovado
                }
              />
            )}

          </section>
        )}

        {/* RESUMO */}

        <section className="rounded-3xl bg-white p-4 shadow-sm">

          <h2 className="font-extrabold">
            Resumo do pedido
          </h2>

          <div className="mt-4 space-y-3">

            {itensResumo.map(
              (
                item
              ) => (
                <div
                  key={
                    item.id
                  }
                  className="flex justify-between gap-3 text-sm"
                >

                  <span className="text-zinc-600">
                    {item.quantidade}x{" "}
                    {item.nome}
                  </span>

                  <span className="font-semibold">
                    {formatarPreco(
                      item.subtotal
                    )}
                  </span>

                </div>
              )
            )}

            <div className="border-t border-zinc-100 pt-3">

              <div className="flex justify-between text-sm text-zinc-500">

                <span>
                  {dadosCheckout.tipoEntrega ===
                  "entrega"
                    ? "Entrega"
                    : "Retirada"}
                </span>

                <span>
                  {dadosCheckout.tipoEntrega ===
                  "retirada"
                    ? "Grátis"
                    : taxaACombinar
                      ? "A combinar"
                      : taxaEntrega === 0
                        ? "Grátis"
                        : formatarPreco(
                            taxaEntrega
                          )}
                </span>

              </div>

              <div className="mt-3 flex justify-between font-bold">

                <span>
                  Total
                </span>

                <span className="text-xl">
                  {formatarPreco(
                    total
                  )}
                </span>

              </div>

            </div>

          </div>

        </section>

        {/* CLIENTE */}

        <section className="rounded-3xl bg-white p-4 shadow-sm">

          <p className="text-[11px] font-semibold uppercase tracking-wide text-zinc-400">
            Cliente
          </p>

          <p className="mt-1 font-bold">
            {dadosCheckout.clienteNome}
          </p>

          <p className="mt-1 text-sm text-zinc-500">
            {dadosCheckout.clienteTelefone}
          </p>

        </section>

        {/* ENDEREÇO */}

        {dadosCheckout.tipoEntrega ===
          "entrega" && (
          <section className="rounded-3xl bg-white p-4 shadow-sm">

            <div className="flex gap-3">

              <MapPin
                size={18}
              />

              <div>

                <h2 className="text-sm font-extrabold">
                  Endereço
                </h2>

                <p className="mt-1 text-xs leading-5 text-zinc-500">
                  {dadosCheckout.rua},{" "}
                  {dadosCheckout.numero}

                  <br />

                  {dadosCheckout.bairro}

                  {dadosCheckout.complemento && (
                    <>
                      <br />

                      Complemento:{" "}
                      {dadosCheckout.complemento}
                    </>
                  )}
                </p>

              </div>

            </div>

          </section>
        )}

      </section>

      {/* BOTÃO PIX */}

      {formaPagamento ===
        "pix" && (
        <div className="fixed inset-x-0 bottom-0 z-[100] border-t border-zinc-200 bg-white/95 px-3 pt-2 pb-[max(10px,env(safe-area-inset-bottom))] shadow-[0_-8px_30px_rgba(0,0,0,0.12)] backdrop-blur">

          <button
            type="button"
            onClick={
              confirmarPedidoPix
            }
            disabled={
              salvandoPedido ||
              !pixDisponivel ||
              !pedidoPixId ||
              !pixCopiaECola ||
              !whatsappLoja
            }
            className="mx-auto flex h-16 w-full max-w-md items-center justify-between rounded-2xl bg-green-600 px-5 !text-white shadow-xl transition disabled:bg-zinc-300"
          >

            <div className="flex items-center gap-3">

              <MessageCircle
                size={20}
              />

              <div className="text-left">

                <p className="text-[11px] opacity-80">
                  {salvandoPedido
                    ? "Registrando..."
                    : "Avisar a loja"}
                </p>

                <p className="text-[15px] font-extrabold">
                  {salvandoPedido
                    ? "Aguarde"
                    : "Já paguei — enviar pedido"}
                </p>

              </div>

            </div>

            <div className="text-right">

              <span className="font-extrabold">
                {formatarPreco(
                  total
                )}
              </span>

              {taxaACombinar && (
                <p className="text-[10px] opacity-80">
                  + entrega a combinar
                </p>
              )}

            </div>

          </button>

        </div>
      )}

    </main>
  );
}
