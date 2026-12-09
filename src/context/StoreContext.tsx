"use client";

import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useState,
  useRef,
  useSyncExternalStore,
} from "react";

import {
  usePathname,
} from "next/navigation";

import {
  useAuth,
} from "@/context/AuthContext";

import {
  supabase,
} from "@/lib/supabase";

export type TemaLoja =
  | "azul-escuro"
  | "verde-jade"
  | "roxo-magico"
  | "vermelho-rubi"
  | "azul-ceu"
  | "nude"
  | "rosa-claro"
  | "amarelo-claro"
  | "lilas"
  | "verde-claro"
  | "vermelho-claro"
  | "branco"
  | "verde"
  | "vermelho"
  | "preto";

export type Loja = {
  id: number;
  nome: string;
  descricao: string;
  whatsapp: string;
  chave_pix: string;

  aceita_pix: boolean;
  aceita_cartao: boolean;
  mercado_pago_conectado: boolean;

  cidade: string;
  estado: string;
  logo: string;
  banner: string;

  ativo: boolean;
  configuracao_concluida: boolean;
  bloqueada_por_assinatura: boolean;

  taxa_entrega: number;
  taxa_entrega_a_combinar: boolean;
  retirada_permitida: boolean;

  endereco: string;
  numero: string;
  bairro: string;
  cep: string;

  latitude: number | null;
  longitude: number | null;
  google_maps_url: string;

  slug: string;
  dono_id?: string | null;

  aberto_manual?: boolean;
  usar_horario?: boolean;
  horario_abertura?: string | null;
  horario_fechamento?: string | null;
  mensagem_fora_horario?: string | null;

  pedido_minimo?: number;
  entrega_ativa?: boolean;
  tempo_entrega_min?: number;
  tempo_entrega_max?: number;
  tema_admin: TemaLoja;
  tema_loja: TemaLoja;
};

export type Perfil = {
  id: string;
  nome: string;
  loja_id: number | null;

  papel:
    | "proprietario"
    | "gerente"
    | "atendente";

  ativo: boolean;
};

type StoreContextType = {
  loja: Loja | null;
  perfil: Perfil | null;
  carregando: boolean;
  erroLoja: string | null;
  slugPublico: string | null;
  recarregarLoja: () => Promise<void>;

  salvarLoja: (
    dados: Partial<
      Omit<
        Loja,
        "id" |
        "bloqueada_por_assinatura"
      >
    >
  ) => Promise<void>;
};

const StoreContext =
  createContext<
    StoreContextType | undefined
  >(undefined);

const CHAVE_LOJA_PUBLICA =
  "lojas_ai_loja_publica";

function converterLoja(
  data: Record<string, unknown>
): Loja {
  const temasAdminValidos: TemaLoja[] = [
    "azul-escuro",
    "verde-jade",
    "roxo-magico",
    "vermelho-rubi",
  ];

  const temasLojaValidos: TemaLoja[] = [
    "azul-ceu",
    "nude",
    "rosa-claro",
    "amarelo-claro",
    "lilas",
    "verde-claro",
    "vermelho-claro",
  ];

  const normalizarTemaAdmin = (
    valor: unknown
  ): TemaLoja => {
    if (
      temasAdminValidos.includes(
        valor as TemaLoja
      )
    ) {
      return valor as TemaLoja;
    }

    if (valor === "verde") {
      return "verde-jade";
    }

    if (valor === "vermelho") {
      return "vermelho-rubi";
    }

    return "azul-escuro";
  };

  const normalizarTemaLoja = (
    valor: unknown
  ): TemaLoja => {
    if (
      temasLojaValidos.includes(
        valor as TemaLoja
      )
    ) {
      return valor as TemaLoja;
    }

    if (valor === "verde") {
      return "verde-claro";
    }

    if (valor === "vermelho") {
      return "vermelho-claro";
    }

    return "azul-ceu";
  };

  return {
    id:
      Number(
        data.id
      ),

    nome:
      (typeof data.nome === "string" ? data.nome : ""),

    descricao:
      (typeof data.descricao === "string" ? data.descricao : ""),

    whatsapp:
      (typeof data.whatsapp === "string" ? data.whatsapp : ""),

    chave_pix:
      (typeof data.chave_pix === "string" ? data.chave_pix : ""),

    aceita_pix:
      (typeof data.aceita_pix === "boolean" ? data.aceita_pix : true),

    aceita_cartao:
      (typeof data.aceita_cartao === "boolean" ? data.aceita_cartao : false),

    mercado_pago_conectado:
      (typeof data.mercado_pago_conectado === "boolean" ? data.mercado_pago_conectado : false),

    cidade:
      (typeof data.cidade === "string" ? data.cidade : ""),

    estado:
      (typeof data.estado === "string" ? data.estado : ""),

    logo:
      (typeof data.logo === "string" ? data.logo : ""),

    banner:
      (typeof data.banner === "string" ? data.banner : ""),

    ativo:
      (typeof data.ativo === "boolean" ? data.ativo : true),

    configuracao_concluida:
      (typeof data.configuracao_concluida === "boolean" ? data.configuracao_concluida : false),

    bloqueada_por_assinatura:
      (typeof data.bloqueada_por_assinatura === "boolean" ? data.bloqueada_por_assinatura : true),

    taxa_entrega:
      Number(
        data.taxa_entrega ??
        0
      ),

    taxa_entrega_a_combinar:
      (typeof data.taxa_entrega_a_combinar === "boolean" ? data.taxa_entrega_a_combinar : false),

    retirada_permitida:
      (typeof data.retirada_permitida === "boolean" ? data.retirada_permitida : true),

    endereco:
      (typeof data.endereco === "string" ? data.endereco : ""),

    numero:
      (typeof data.numero === "string" ? data.numero : ""),

    bairro:
      (typeof data.bairro === "string" ? data.bairro : ""),

    cep:
      (typeof data.cep === "string" ? data.cep : ""),

    latitude:
      data.latitude ==
      null
        ? null
        : Number(
            data.latitude
          ),

    longitude:
      data.longitude ==
      null
        ? null
        : Number(
            data.longitude
          ),

    google_maps_url:
      (typeof data.google_maps_url === "string" ? data.google_maps_url : ""),

    slug:
      (typeof data.slug === "string" ? data.slug : ""),

    dono_id:
      (typeof data.dono_id === "string" ? data.dono_id : null),

    aberto_manual:
      (typeof data.aberto_manual === "boolean" ? data.aberto_manual : true),

    usar_horario:
      (typeof data.usar_horario === "boolean" ? data.usar_horario : false),

    horario_abertura:
      (typeof data.horario_abertura === "string" ? data.horario_abertura : null),

    horario_fechamento:
      (typeof data.horario_fechamento === "string" ? data.horario_fechamento : null),

    mensagem_fora_horario:
      (typeof data.mensagem_fora_horario === "string" ? data.mensagem_fora_horario : ""),

    pedido_minimo:
      Number(
        data.pedido_minimo ??
        0
      ),

    entrega_ativa:
      (typeof data.entrega_ativa === "boolean" ? data.entrega_ativa : true),

    tempo_entrega_min:
      Number(
        data.tempo_entrega_min ??
        35
      ),

    tempo_entrega_max:
      Number(
        data.tempo_entrega_max ??
          50
      ),

    tema_admin:
      normalizarTemaAdmin(
        data.tema_admin
      ),

    tema_loja:
      normalizarTemaLoja(
        data.tema_loja
      ),
  };
}

function extrairSlug(
  pathname: string
) {
  const partes =
    pathname
      .split("/")
      .filter(Boolean);

  if (
    partes[0] !==
    "loja"
  ) {
    return null;
  }

  return (
    partes[1] ||
    null
  );
}

const EVENTO_SLUG = "lojas-ai-slug-alterado";

function lerSlugPersistido(): string | null {
  try {
    return window.localStorage.getItem(CHAVE_LOJA_PUBLICA);
  } catch {
    return null;
  }
}

function inscreverSlug(notificar: () => void) {
  window.addEventListener("storage", notificar);
  window.addEventListener(EVENTO_SLUG, notificar);
  return () => {
    window.removeEventListener("storage", notificar);
    window.removeEventListener(EVENTO_SLUG, notificar);
  };
}

function persistirSlug(slug: string) {
  try {
    if (lerSlugPersistido() !== slug) {
      window.localStorage.setItem(CHAVE_LOJA_PUBLICA, slug);
      window.dispatchEvent(new Event(EVENTO_SLUG));
    }
  } catch {
    // O armazenamento local é opcional.
  }
}

function slugNoServidor(): string | null {
  return null;
}

type ResultadoLoja = {
  loja: Loja | null;
  perfil: Perfil | null;
  erroLoja: string | null;
};

type EstadoLoja = ResultadoLoja & {
  chave: string;
  carregando: boolean;
};

const resultadoVazio: ResultadoLoja = {
  loja: null,
  perfil: null,
  erroLoja: null,
};

async function consultarLoja(
  admin: boolean,
  usuarioId: string | null,
  slug: string | null,
  signal: AbortSignal
): Promise<ResultadoLoja> {
  if (admin) {
    if (!usuarioId) return resultadoVazio;

    const { data, error } = await supabase
      .from("perfis")
      .select("id,nome,loja_id,papel,ativo")
      .eq("id", usuarioId)
      .abortSignal(signal)
      .maybeSingle();
    if (error) throw error;
    if (!data) return { ...resultadoVazio, erroLoja: "Usuário sem perfil." };

    const perfil: Perfil = {
      id: data.id,
      nome: data.nome ?? "",
      loja_id: data.loja_id == null ? null : Number(data.loja_id),
      papel: data.papel ?? "proprietario",
      ativo: data.ativo ?? true,
    };
    if (!perfil.ativo) {
      return { ...resultadoVazio, perfil, erroLoja: "Usuário desativado." };
    }
    if (!perfil.loja_id) {
      return { ...resultadoVazio, perfil, erroLoja: "Usuário sem loja vinculada." };
    }
    const { data: lojaData, error: lojaError } = await supabase
      .from("lojas")
      .select("*")
      .eq("id", perfil.loja_id)
      .abortSignal(signal)
      .maybeSingle();
    if (lojaError) throw lojaError;
    return {
      perfil,
      loja: lojaData ? converterLoja(lojaData) : null,
      erroLoja: lojaData ? null : "Loja não encontrada.",
    };
  }

  if (!slug) return resultadoVazio;
  const { data, error } = await supabase
    .from("lojas")
    .select("*")
    .eq("slug", slug)
    .eq("ativo", true)
    .eq("configuracao_concluida", true)
    .eq("bloqueada_por_assinatura", false)
    .abortSignal(signal)
    .maybeSingle();
  if (error) throw error;
  return {
    perfil: null,
    loja: data ? converterLoja(data) : null,
    erroLoja: data ? null : "Esta loja está temporariamente indisponível.",
  };
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { user, carregandoAuth } = useAuth();
  const usuarioId = user?.id ?? null;
  const admin = pathname.startsWith("/admin");
  const slugDaUrl = extrairSlug(pathname);
  const slugPersistido = useSyncExternalStore(
    inscreverSlug, lerSlugPersistido, slugNoServidor
  );

  useEffect(() => {
    if (slugDaUrl) persistirSlug(slugDaUrl);
  }, [slugDaUrl]);

  const rotaDependeDaLoja = pathname === "/pagamento" || pathname.startsWith("/pagamento/");
  const slugPublico = slugDaUrl || (rotaDependeDaLoja ? slugPersistido : null);
  const chave = JSON.stringify([admin, usuarioId, slugPublico, pathname]);
  const [estado, setEstado] = useState<EstadoLoja | null>(null);
  const consultaAtual = useRef<AbortController | null>(null);
  const atual = estado?.chave === chave ? estado : null;
  const loja = carregandoAuth ? null : atual?.loja ?? null;
  const perfil = carregandoAuth ? null : atual?.perfil ?? null;
  const erroLoja = carregandoAuth ? null : atual?.erroLoja ?? null;
  const carregando = carregandoAuth || !atual || atual.carregando;

  const iniciarConsulta = useCallback(() => {
    consultaAtual.current?.abort();
    const controller = new AbortController();
    consultaAtual.current = controller;
    return {
      controller,
      promessa: consultarLoja(admin, usuarioId, slugPublico, controller.signal),
    };
  }, [admin, usuarioId, slugPublico]);

  const aplicarResultado = useCallback((resultado: ResultadoLoja, controller: AbortController) => {
    if (controller.signal.aborted || consultaAtual.current !== controller) return;
    setEstado({ ...resultado, chave, carregando: false });
    if (!admin && resultado.loja?.slug) persistirSlug(resultado.loja.slug);
  }, [admin, chave]);

  const tratarErro = useCallback((error: unknown, controller: AbortController) => {
    if (controller.signal.aborted || consultaAtual.current !== controller) return;
    console.error("Erro ao carregar loja:", error);
    setEstado({ ...resultadoVazio, chave, carregando: false,
      erroLoja: "Não foi possível carregar os dados da loja." });
  }, [chave]);

  useEffect(() => {
    if (carregandoAuth) return;
    const { controller, promessa } = iniciarConsulta();
    void promessa.then(
      resultado => aplicarResultado(resultado, controller),
      error => tratarErro(error, controller)
    );
    return () => {
      consultaAtual.current?.abort();
      consultaAtual.current = null;
    };
  }, [carregandoAuth, chave, iniciarConsulta, aplicarResultado, tratarErro]);

  const recarregarLoja = useCallback(async () => {
    if (carregandoAuth) return;
    setEstado(anterior => ({
      ...(anterior?.chave === chave ? anterior : resultadoVazio),
      chave, carregando: true, erroLoja: null,
    }));
    const { controller, promessa } = iniciarConsulta();
    try {
      aplicarResultado(await promessa, controller);
    } catch (error) {
      tratarErro(error, controller);
    }
  }, [carregandoAuth, chave, iniciarConsulta, aplicarResultado, tratarErro]);

  const salvarLoja: StoreContextType["salvarLoja"] = async (dados) => {
    if (!user) throw new Error("Usuário não autenticado.");
    if (!loja) throw new Error("Nenhuma loja vinculada.");

    const { data, error } = await supabase
      .from("lojas")
      .update(dados)
      .eq("id", loja.id)
      .select("*")
      .single();
    if (error) throw error;
    const lojaAtualizada = converterLoja(data);
    setEstado(anterior => anterior?.chave === chave
      ? { ...anterior, loja: lojaAtualizada }
      : anterior);
  };

  return (
    <StoreContext.Provider value={{
      loja, perfil, carregando, erroLoja, slugPublico, recarregarLoja, salvarLoja,
    }}>
      {children}
    </StoreContext.Provider>
  );
}

export function useStore() {
  const context =
    useContext(
      StoreContext
    );

  if (!context) {
    throw new Error(
      "useStore deve ser usado dentro de StoreProvider"
    );
  }

  return context;
}
