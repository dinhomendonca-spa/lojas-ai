"use client";

import {
  CardPayment,
  initMercadoPago,
} from "@mercadopago/sdk-react";

import { Loader2, RefreshCw } from "lucide-react";

import {
  type ComponentProps,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";

import {
  recuperarPagamento,
  gerarLinkAcompanhamento,
  permiteNovaTentativa,
} from "@/lib/mercadopago/recuperacao-cliente";

type Item = {
  id: number;
  quantidade: number;
};

type DadosPagamento = {
  pedidoId: number;
  tokenPublico: string;
  orderId: string | null;
  status: string | null;
  statusDetail: string | null;
};

type Props = {
  lojaId: number;
  total: number;
  itens: Item[];
  clienteNome: string;
  clienteTelefone: string;
  tipoEntrega: "entrega" | "retirada";
  rua?: string;
  numero?: string;
  bairro?: string;
  complemento?: string;
  onAprovado: (dados: DadosPagamento) => void;
};

type CardPaymentSubmit = NonNullable<
  ComponentProps<typeof CardPayment>["onSubmit"]
>;

type RegistroLocal = {
  chave: string;
  estado:
    | "iniciado"
    | "indefinido"
    | "aprovado"
    | "recusado";
  pedidoId?: number;
  tokenPublico?: string;
};

const UUID =
  /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;

function lerRegistro(
  storageKey: string
): RegistroLocal | null {

  const bruto = localStorage.getItem(storageKey);

  if (!bruto) return null;

  const registro = JSON.parse(bruto) as RegistroLocal;

  if (
    !registro ||
    typeof registro.chave !== "string" ||
    !UUID.test(registro.chave) ||
    ![
      "iniciado",
      "indefinido",
      "aprovado",
      "recusado",
    ].includes(registro.estado)
  ) {
    throw new Error(
      "Registro financeiro local invalido."
    );
  }

  return registro;
}

export default function MercadoPagoCard({
  lojaId,
  total,
  itens,
  clienteNome,
  clienteTelefone,
  tipoEntrega,
  rua,
  numero,
  bairro,
  complemento,
  onAprovado,
}: Props) {

  const [publicKey, setPublicKey] =
    useState<string | null>(null);

  const [erro, setErro] =
    useState<string | null>(null);

  const [aviso, setAviso] =
    useState<string | null>(null);

  const [carregando, setCarregando] =
    useState(true);

  const [processando, setProcessando] =
    useState(false);

  const [recuperando, setRecuperando] =
    useState(false);

  const [bloqueado, setBloqueado] =
    useState(false);

  const [compraConcluida, setCompraConcluida] =
    useState(false);

  const [acompanhamento, setAcompanhamento] =
    useState<string | null>(null);

  const emAndamento = useRef(false);

  const storageKey =
    `lojas-ai-cartao-v1:${lojaId}`;

  const lockKey =
    `lojas-ai-financeiro:${lojaId}`;

  const salvarRegistro = useCallback(
    (registro: RegistroLocal) => {

      localStorage.setItem(
        storageKey,
        JSON.stringify(registro)
      );

    },
    [storageKey]
  );

  const carregarFormulario = useCallback(
    async () => {

      const resposta = await fetch(
        `/api/mercadopago/config?loja_id=${lojaId}`,
        {
          cache: "no-store",
          signal: AbortSignal.timeout(8000),
        }
      );

      const dados = await resposta.json();

      if (
        !resposta.ok ||
        typeof dados.publicKey !== "string" ||
        !dados.publicKey
      ) {
        throw new Error(
          "Pagamento por cartao indisponivel."
        );
      }

      initMercadoPago(
        dados.publicKey,
        { locale: "pt-BR" }
      );

      setPublicKey(dados.publicKey);

    },
    [lojaId]
  );

  const consultarSituacao = useCallback(
    async () => {

      setRecuperando(true);
      setBloqueado(true);
      setCompraConcluida(false);

      try {

        const registro = lerRegistro(storageKey);

        if (!registro) {

          setAviso(
            "Nenhum registro financeiro local encontrado."
          );

          return;

        }

        const resultado = await recuperarPagamento(
          lojaId,
          registro.chave
        );

        // Nao substituir um registro criado
        // enquanto a consulta estava em andamento.

        const atual = lerRegistro(storageKey);

        if (
          !atual ||
          atual.chave !== registro.chave
        ) {
          return;
        }

        if (resultado.estado !== "encontrado") {

          setAviso(
            "Ainda nao foi possivel confirmar o pagamento. Nao pague novamente."
          );

          return;

        }

        const pagamento = resultado.pagamento;

        setAcompanhamento(
          gerarLinkAcompanhamento(pagamento)
        );

        const atualizado: RegistroLocal = {
          chave: registro.chave,
          estado: "indefinido",
          pedidoId: pagamento.pedidoId,
          tokenPublico: pagamento.tokenPublico,
        };

        if (pagamento.estado === "aprovado") {

          atualizado.estado = "aprovado";

          salvarRegistro(atualizado);

          setCompraConcluida(
            pagamento.statusPedido === "concluido"
          );

          setAviso(
            "Pagamento aprovado. Acompanhe seu pedido."
          );

          return;

        }

        if (permiteNovaTentativa(pagamento)) {

          atualizado.estado = "recusado";

          salvarRegistro(atualizado);

          await carregarFormulario();

          setAviso(
            "Pagamento recusado. Voce pode tentar outro cartao."
          );

          setBloqueado(false);

          return;

        }

        salvarRegistro(atualizado);

        setAviso(
          "Pagamento em verificacao. Consulte novamente antes de realizar outra compra."
        );

      } catch {

        setAviso(
          "Nao foi possivel recuperar a situacao financeira."
        );

        setBloqueado(true);

      } finally {

        setRecuperando(false);

      }
    },
    [
      lojaId,
      storageKey,
      salvarRegistro,
      carregarFormulario,
    ]
  );

  useEffect(() => {

    let ativo = true;

    const carregar = async () => {

      try {

        setCarregando(true);
        setErro(null);
        setAviso(null);
        setAcompanhamento(null);
        setCompraConcluida(false);
        setPublicKey(null);

        const registro = lerRegistro(storageKey);

        if (!ativo) return;

        if (registro) {

          setBloqueado(true);

          if (
            registro.pedidoId &&
            registro.tokenPublico &&
            UUID.test(registro.tokenPublico)
          ) {
            setAcompanhamento(
              `/pedido/${registro.pedidoId}#token=${encodeURIComponent(registro.tokenPublico)}`
            );
          }

          await consultarSituacao();

        } else {

          await carregarFormulario();

          if (ativo) {
            setBloqueado(false);
          }

        }

      } catch {

        if (ativo) {

          setErro(
            "Nao foi possivel carregar o pagamento seguro."
          );

        }

      } finally {

        if (ativo) {
          setCarregando(false);
        }

      }

    };

    void carregar();

    return () => {
      ativo = false;
    };

  }, [
    storageKey,
    consultarSituacao,
    carregarFormulario,
  ]);

  useEffect(() => {

    const sincronizar = (evento: StorageEvent) => {

      if (
        evento.key !== storageKey &&
        evento.key !== null
      ) {
        return;
      }

      setBloqueado(true);
      setCompraConcluida(false);

      setAviso(
        "O registro financeiro foi alterado em outra aba. Consulte a situacao antes de continuar."
      );

    };

    window.addEventListener(
      "storage",
      sincronizar
    );

    return () => {

      window.removeEventListener(
        "storage",
        sincronizar
      );

    };

  }, [storageKey]);

  const iniciarNovaCompra = async () => {

    if (
      !compraConcluida ||
      processando ||
      recuperando ||
      !navigator.locks
    ) {
      return;
    }

    try {

      await navigator.locks.request(
        lockKey,
        { ifAvailable: true },
        async (lock) => {

          if (!lock) return;

          const registro = lerRegistro(storageKey);

          if (!registro) return;

          const resultado = await recuperarPagamento(
            lojaId,
            registro.chave
          );

          if (
            resultado.estado !== "encontrado" ||
            resultado.pagamento.estado !== "aprovado" ||
            resultado.pagamento.statusPedido !== "concluido"
          ) {

            setCompraConcluida(false);

            setAviso(
              "A compra anterior ainda nao foi concluida."
            );

            return;

          }

          const atual = lerRegistro(storageKey);

          if (
            !atual ||
            atual.chave !== registro.chave
          ) {
            return;
          }

          await carregarFormulario();

          localStorage.removeItem(storageKey);

          setCompraConcluida(false);
          setAcompanhamento(null);
          setAviso(null);
          setBloqueado(false);

        }
      );

    } catch {

      setAviso(
        "Nao foi possivel liberar uma nova compra."
      );

    }

  };

  const onSubmit: CardPaymentSubmit =
    async (formData, additionalData) => {

      if (
        emAndamento.current ||
        bloqueado ||
        recuperando
      ) {
        throw new Error(
          "Existe um pagamento em verificacao."
        );
      }

      if (!navigator.locks) {

        setAviso(
          "Este navegador nao oferece o controle de concorrencia necessario."
        );

        throw new Error(
          "Navegador nao compativel."
        );

      }

      emAndamento.current = true;

      setProcessando(true);
      setAviso(null);

      try {

        await navigator.locks.request(
          lockKey,
          { ifAvailable: true },

          async (lock) => {

            if (!lock) {

              setBloqueado(true);

              setAviso(
                "Existe um pagamento em processamento em outra aba."
              );

              return;

            }

            const anterior = lerRegistro(storageKey);

            if (anterior) {

              const recuperado = await recuperarPagamento(
                lojaId,
                anterior.chave
              );

              if (
                recuperado.estado !== "encontrado" ||
                !permiteNovaTentativa(
                  recuperado.pagamento
                )
              ) {

                setBloqueado(true);

                setAviso(
                  "Existe uma compra anterior. Consulte sua situacao."
                );

                return;

              }

            }

            const registro: RegistroLocal = {
              chave: crypto.randomUUID(),
              estado: "iniciado",
            };

            // Persistir antes de enviar a cobranca.

            salvarRegistro(registro);

            try {

              const resposta = await fetch(
                "/api/mercadopago/pagar",
                {
                  method: "POST",

                  headers: {
                    "Content-Type": "application/json",
                  },

                  cache: "no-store",
                  redirect: "error",

                  signal: AbortSignal.timeout(45000),

                  body: JSON.stringify({
                    loja_id: lojaId,
                    chave_idempotencia: registro.chave,
                    total_esperado: total.toFixed(2),

                    itens: itens.map((item) => ({
                      id: item.id,
                      quantidade: item.quantidade,
                    })),

                    cliente_nome: clienteNome,
                    cliente_telefone: clienteTelefone,
                    tipo_entrega: tipoEntrega,

                    rua,
                    numero,
                    bairro,
                    complemento,

                    token: formData.token,

                    payment_method_id:
                      formData.payment_method_id,

                    payment_type_id:
                      additionalData?.paymentTypeId ||
                      "credit_card",

                    installments:
                      formData.installments,

                    payer: formData.payer,
                  }),
                }
              );

              const dados = await resposta.json();

              if (
                Number.isSafeInteger(dados.pedidoId) &&
                dados.pedidoId > 0 &&
                typeof dados.tokenPublico === "string" &&
                UUID.test(dados.tokenPublico)
              ) {

                registro.pedidoId = dados.pedidoId;
                registro.tokenPublico = dados.tokenPublico;

                setAcompanhamento(
                  `/pedido/${dados.pedidoId}#token=${encodeURIComponent(dados.tokenPublico)}`
                );

              }

              if (
                resposta.ok &&
                dados.success === true &&
                dados.estado === "aprovado" &&
                registro.pedidoId &&
                registro.tokenPublico
              ) {

                registro.estado = "aprovado";

                salvarRegistro(registro);

                setBloqueado(true);

                onAprovado({
                  pedidoId: registro.pedidoId,
                  tokenPublico: registro.tokenPublico,
                  orderId: dados.orderId ?? null,
                  status: dados.status ?? null,
                  statusDetail: dados.statusDetail ?? null,
                });

                return;

              }

              if (
                resposta.status === 422 &&
                dados.estado === "recusado" &&
                registro.pedidoId &&
                registro.tokenPublico
              ) {

                registro.estado = "recusado";

                salvarRegistro(registro);

                setAviso(
                  "Pagamento recusado. Voce pode tentar outro cartao."
                );

                return;

              }

              registro.estado = "indefinido";

              salvarRegistro(registro);

              setBloqueado(true);

              setAviso(
                "Pagamento nao confirmado. Consulte a situacao antes de tentar novamente."
              );

            } catch {

              if (registro.estado !== "aprovado") {

                registro.estado = "indefinido";

                try {
                  salvarRegistro(registro);
                } catch {
                  // Preservar o registro inicial.
                }

              }

              setBloqueado(true);

              setAviso(
                "Nao foi possivel confirmar o pagamento. Nao pague novamente."
              );

            }

          }
        );

      } catch {

        setBloqueado(true);

        setAviso(
          "Nao foi possivel iniciar o fluxo financeiro seguro."
        );

      } finally {

        emAndamento.current = false;

        setProcessando(false);

      }

    };

  const onError = async () => {

    setAviso(
      "O formulario de pagamento encontrou um problema."
    );

  };

  const onReady = async () => {
    // Formulario pronto.
  };

  if (carregando) {

    return (
      <div className="flex min-h-32 items-center justify-center rounded-2xl bg-zinc-50">
        <div className="text-center">
          <Loader2
            size={24}
            className="mx-auto animate-spin text-blue-600"
          />
          <p className="mt-2 text-xs text-zinc-500">
            Carregando pagamento seguro...
          </p>
        </div>
      </div>
    );

  }

  if (erro) {

    return (
      <div className="rounded-2xl bg-red-50 p-4 text-sm font-semibold text-red-700">
        {erro}
      </div>
    );

  }

  return (
    <div className="space-y-4 overflow-hidden rounded-2xl">

      {aviso && (
        <div
          role="status"
          className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm font-semibold text-amber-800"
        >
          {aviso}
        </div>
      )}

      {acompanhamento && (
        <a
          href={acompanhamento}
          className="block rounded-xl bg-zinc-900 p-3 text-center text-sm font-semibold text-white!"
        >
          Acompanhar pedido
        </a>
      )}

      {bloqueado && (
        <button
          type="button"
          onClick={() => void consultarSituacao()}
          disabled={recuperando || processando}
          className="flex w-full items-center justify-center gap-2 rounded-xl border border-zinc-300 bg-white p-3 text-sm font-semibold text-zinc-800 disabled:opacity-50"
        >
          <RefreshCw
            size={18}
            className={recuperando ? "animate-spin" : ""}
          />

          {recuperando
            ? "Consultando pagamento..."
            : "Consultar situacao do pagamento"}
        </button>
      )}

      {compraConcluida && (
        <button
          type="button"
          onClick={() => void iniciarNovaCompra()}
          disabled={recuperando || processando}
          className="w-full rounded-xl bg-blue-600 p-3 text-sm font-semibold text-white! disabled:opacity-50"
        >
          Iniciar nova compra
        </button>
      )}

      {processando && (
        <div
          role="status"
          className="flex items-center gap-3 rounded-xl bg-blue-50 p-4 text-sm text-blue-800"
        >
          <Loader2
            size={20}
            className="animate-spin"
          />
          Processando pagamento. Aguarde.
        </div>
      )}

      {!bloqueado && publicKey && (
        <CardPayment
          initialization={{ amount: total }}
          onSubmit={onSubmit}
          onReady={onReady}
          onError={onError}
        />
      )}

    </div>
  );

}