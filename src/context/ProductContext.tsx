"use client";

import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { useStore } from "@/context/StoreContext";
import { supabase } from "@/lib/supabase";

export type AjusteImagem = "conter" | "preencher";

export type Produto = {
  id: number;
  loja_id: number;
  nome: string;
  descricao: string;
  categoria: string;
  preco: number;
  estoque: number;
  estoque_controlado: boolean;
  imagem: string;
  ajuste_imagem: AjusteImagem;
  imagem_posicao_x: number;
  imagem_posicao_y: number;
  ativo: boolean;
};

type NovoProduto = Omit<Produto, "id" | "loja_id">;

type ProductContextType = {
  produtos: Produto[];
  carregando: boolean;
  adicionarProduto: (produto: NovoProduto) => Promise<void>;
  excluirProduto: (id: number) => Promise<void>;
  alternarStatus: (id: number) => Promise<void>;
  recarregarProdutos: () => Promise<void>;
};

const ProductContext = createContext<ProductContextType | undefined>(undefined);

function normalizarAjusteImagem(valor: unknown): AjusteImagem {
  return valor === "preencher" ? "preencher" : "conter";
}

async function consultarProdutos(lojaId: number, signal: AbortSignal): Promise<Produto[]> {
  const { data, error } = await supabase
    .from("produtos")
    .select("*")
    .eq("loja_id", lojaId)
    .order("created_at", { ascending: true })
    .abortSignal(signal);

  if (error) throw error;

  return (data ?? []).map((produto): Produto => ({
    id: Number(produto.id),
    loja_id: Number(produto.loja_id),
    nome: produto.nome ?? "",
    descricao: produto.descricao ?? "",
    categoria: produto.categoria ?? "",
    preco: Number(produto.preco ?? 0),
    estoque: Number(produto.estoque ?? 0),
    estoque_controlado: produto.estoque_controlado ?? true,
    imagem: produto.imagem ?? "/images/logo.png",
    ajuste_imagem: normalizarAjusteImagem(produto.ajuste_imagem),
    imagem_posicao_x: Number(produto.imagem_posicao_x ?? 50),
    imagem_posicao_y: Number(produto.imagem_posicao_y ?? 50),
    ativo: produto.ativo ?? true,
  }));
}

type ResultadoProdutos = { lojaId: number; produtos: Produto[] };

export function ProductProvider({ children }: { children: ReactNode }) {
  const { loja, carregando: carregandoLoja } = useStore();
  const lojaId = loja?.id ?? null;
  const [resultado, setResultado] = useState<ResultadoProdutos | null>(null);
  const [lojaRecarregando, setLojaRecarregando] = useState<number | null>(null);
  const consultaAtual = useRef<AbortController | null>(null);
  const lojaAtiva = useRef<number | null>(null);

  const produtos = !carregandoLoja && resultado?.lojaId === lojaId
    ? resultado.produtos
    : [];
  const carregando = carregandoLoja || (lojaId !== null && (
    resultado?.lojaId !== lojaId || lojaRecarregando === lojaId
  ));

  const iniciarConsulta = useCallback((id: number) => {
    if (lojaAtiva.current !== id) return null;
    consultaAtual.current?.abort();
    const controller = new AbortController();
    consultaAtual.current = controller;
    return controller;
  }, []);

  useEffect(() => {
    if (carregandoLoja || lojaId === null) return;
    lojaAtiva.current = lojaId;
    const controller = iniciarConsulta(lojaId);
    if (!controller) return;

    consultarProdutos(lojaId, controller.signal)
      .then((lista) => {
        if (!controller.signal.aborted) {
          setResultado({ lojaId, produtos: lista });
        }
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          console.error("Erro ao carregar produtos:", error);
          setResultado({ lojaId, produtos: [] });
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLojaRecarregando(null);
      });

    return () => {
      lojaAtiva.current = null;
      consultaAtual.current?.abort();
    };
  }, [lojaId, carregandoLoja, iniciarConsulta]);

  const recarregarProdutos = useCallback(async () => {
    if (carregandoLoja || lojaId === null) return;
    const controller = iniciarConsulta(lojaId);
    if (!controller) return;
    setLojaRecarregando(lojaId);
    try {
      const lista = await consultarProdutos(lojaId, controller.signal);
      if (!controller.signal.aborted) {
        setResultado({ lojaId, produtos: lista });
      }
    } catch (error) {
      if (!controller.signal.aborted) {
        console.error("Erro ao carregar produtos:", error);
        setResultado({ lojaId, produtos: [] });
      }
    } finally {
      if (!controller.signal.aborted) setLojaRecarregando(null);
    }
  }, [lojaId, carregandoLoja, iniciarConsulta]);

  const adicionarProduto = async (produto: NovoProduto) => {
    if (lojaId === null || carregandoLoja) throw new Error("Nenhuma loja carregada.");
    const { error } = await supabase.from("produtos").insert({
      loja_id: lojaId,
      nome: produto.nome,
      descricao: produto.descricao,
      categoria: produto.categoria,
      preco: produto.preco,
      estoque: produto.estoque,
      estoque_controlado: produto.estoque_controlado,
      imagem: produto.imagem,
      ajuste_imagem: normalizarAjusteImagem(produto.ajuste_imagem),
      imagem_posicao_x: produto.imagem_posicao_x,
      imagem_posicao_y: produto.imagem_posicao_y,
      ativo: produto.ativo,
    });
    if (error) {
      console.error("Erro ao cadastrar produto:", error);
      throw error;
    }
    await recarregarProdutos();
  };

  const excluirProduto = async (id: number) => {
    if (lojaId === null || carregandoLoja) throw new Error("Nenhuma loja carregada.");
    const { error } = await supabase.from("produtos").delete()
      .eq("id", id).eq("loja_id", lojaId);
    if (error) {
      console.error("Erro ao excluir produto:", error);
      throw error;
    }
    await recarregarProdutos();
  };

  const alternarStatus = async (id: number) => {
    if (lojaId === null || carregandoLoja) throw new Error("Nenhuma loja carregada.");
    const produto = produtos.find((item) => item.id === id);
    if (!produto) return;
    const { error } = await supabase.from("produtos")
      .update({ ativo: !produto.ativo })
      .eq("id", id).eq("loja_id", lojaId);
    if (error) {
      console.error("Erro ao atualizar produto:", error);
      throw error;
    }
    await recarregarProdutos();
  };

  return (
    <ProductContext.Provider value={{
      produtos,
      carregando,
      adicionarProduto,
      excluirProduto,
      alternarStatus,
      recarregarProdutos,
    }}>
      {children}
    </ProductContext.Provider>
  );
}

export function useProducts() {
  const context = useContext(ProductContext);
  if (!context) {
    throw new Error("useProducts deve ser usado dentro de ProductProvider");
  }
  return context;
}
