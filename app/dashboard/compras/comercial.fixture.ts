// Fixture isolada dos testes de Produtos e da exportação. Não é importada pela tela.
import type { Analise } from "./analise"
import type { Ordem, Painel, Posicao, Produto } from "./modelo"
import type { Oferta, PainelComercial, Preco } from "./comercial"

export function analise(parcial: Partial<Analise> = {}): Analise {
  return {
    consumo30: null,
    mediaDia: null,
    cobertura: null,
    dias: null,
    dataRuptura: null,
    risco: "sem_historico",
    aCaminho: null,
    sugestao: null,
    excesso: null,
    semMaximo: false,
    incompleta: false,
    chegaTarde: false,
    evitada: false,
    media7: null,
    mediaBase: null,
    variacao: null,
    acelerado: false,
    diasSemana: null,
    giroLento: false,
    novaFalta: null,
    prazoMedio: null,
    pedirAte: null,
    historico: [],
    projecao: [],
    ...parcial,
  }
}

type PosicaoComercial = Posicao & { fisico?: string | null }
export function posicao(
  parcial: Partial<PosicaoComercial> & { produto: string; filial: string }
): Posicao {
  const resultado: PosicaoComercial = {
    saldo: null,
    minimo: null,
    maximo: null,
    reservado: null,
    atualizado: null,
    fisico: null,
    estocado: true,
    estoque: "normal",
    compra: "sem_compra",
    atrasos: 0,
    vencida: null,
    proxima: null,
    semData: false,
    dadosIncompletos: false,
    analise: analise(),
    ...parcial,
  }
  return resultado
}

type ProdutoComercial = Produto & { grupo?: string | null }
export function produto(
  parcial: Partial<ProdutoComercial> & { id: string; codigo: string }
): Produto {
  const resultado: ProdutoComercial = {
    descricao: "Produto " + parcial.codigo,
    unidade: "UN",
    referencia: null,
    barras: null,
    grupo: null,
    ...parcial,
  }
  return resultado
}

export function ordem(
  parcial: Partial<Ordem> & { id: string; produto: string; filial: string }
): Ordem {
  return {
    ordem: "o-" + parcial.id,
    numero: parcial.id,
    fornecedor: null,
    comprada: null,
    unidadeCompra: "UN",
    pedida: "0",
    recebida: null,
    pendente: null,
    convertido: null,
    situacao: "confirmada",
    situacaoOrdem: "confirmada",
    estado: "aberto",
    entregas: [],
    ...parcial,
  }
}

export const MALICIOSO = '=HYPERLINK("http://exemplo.invalid","x")'

export function painel(extra: Partial<PainelComercial> = {}): PainelComercial {
  const precos: Preco[] = [
    {
      produto: "p1",
      filial: null,
      condicao: "À vista",
      valor: 10.5,
      principal: true,
    },
    {
      produto: "p1",
      filial: null,
      condicao: "30 dias",
      valor: 11,
      principal: false,
    },
    {
      produto: "p1",
      filial: "f2",
      condicao: "À vista",
      valor: 9.9,
      principal: true,
    },
    {
      produto: "p1",
      filial: "f2",
      condicao: "Cartão",
      valor: 10.2,
      principal: false,
    },
    {
      produto: "p3",
      filial: "f1",
      condicao: "À vista",
      valor: 0,
      principal: true,
    },
    {
      produto: "p3",
      filial: null,
      condicao: "À vista",
      valor: Number.NaN,
      principal: true,
    },
    {
      produto: "p4",
      filial: null,
      condicao: "À vista",
      valor: 5,
      principal: true,
    },
    {
      produto: "p4",
      filial: null,
      condicao: "Prazo",
      valor: 6,
      principal: true,
    },
  ]
  const ofertas: Oferta[] = [
    { produto: "p1", fornecedor: "s1", prazoDias: 7 },
    { produto: "p1", fornecedor: "s2", prazoDias: null },
  ]
  const base: Omit<
    Painel,
    | "podePlanejar"
    | "podeAprovar"
    | "ofertas"
    | "precos"
    | "fornecedoresBloqueados"
    | "fonteOfertas"
  > = {
    demo: true,
    editavel: true,
    hoje: "2026-12-13",
    versao: "v1",
    filiais: [
      { id: "f1", nome: "Matriz" },
      { id: "f2", nome: "Bagé" },
      { id: "f3", nome: "Pelotas" },
    ],
    fornecedores: [
      { id: "s1", nome: "Aços do Sul" },
      { id: "s2", nome: "Metalúrgica Pampa" },
    ],
    produtos: [
      produto({
        id: "p1",
        codigo: "000123",
        descricao: "Ferro chato 01",
        unidade: "KG",
        referencia: "FC-01",
        barras: "7890001",
        grupo: "Ferros e aços",
      }),
      produto({ id: "p2", codigo: "4567", descricao: "Chapa galvanizada" }),
      produto({
        id: "p3",
        codigo: "+99",
        descricao: MALICIOSO,
        grupo: "@grupo",
      }),
      produto({
        id: "p4",
        codigo: "880",
        descricao: "Prego 17x27",
        unidade: "KG",
      }),
    ],
    estoque: [
      posicao({
        produto: "p1",
        filial: "f1",
        saldo: "53.24",
        fisico: "60.24",
        reservado: "7",
        minimo: "100",
        maximo: "400",
        atualizado: "2026-12-13T10:30:00.000Z",
        estoque: "baixo",
        compra: "comprado",
        atrasos: 1,
        vencida: "2026-12-10",
        analise: analise({
          consumo30: 118.57,
          mediaDia: 3.952,
          cobertura: 13.47,
          dias: 13.47,
          dataRuptura: "2026-12-26",
          risco: "mes",
          aCaminho: 100,
          sugestao: 246.76,
          excesso: 0,
          prazoMedio: 7,
          pedirAte: "2026-12-19",
          incompleta: true,
        }),
      }),
      posicao({
        produto: "p1",
        filial: "f2",
        saldo: "0",
        fisico: "0",
        reservado: "0",
        minimo: "10",
        maximo: "50",
        estoque: "baixo",
        compra: "sem_compra",
        proxima: null,
        analise: analise({
          risco: "zerado",
          cobertura: 0,
          dias: 0,
          aCaminho: 0,
          sugestao: 50,
          excesso: 0,
        }),
      }),
      posicao({
        produto: "p1",
        filial: "f3",
        saldo: null,
        fisico: null,
        reservado: null,
        minimo: "5",
        maximo: null,
        estoque: "indeterminado",
        compra: "comprado",
        semData: true,
        analise: analise({ risco: "sem_saldo", semMaximo: true, aCaminho: 20 }),
      }),
      posicao({
        produto: "p2",
        filial: "f1",
        saldo: "12",
        fisico: "12",
        reservado: "0",
        minimo: "2",
        maximo: "8",
        analise: analise({
          risco: "estavel",
          cobertura: 40,
          dias: 40,
          aCaminho: 0,
          excesso: 4,
          consumo30: 9,
        }),
      }),
      posicao({
        produto: "p3",
        filial: "f1",
        saldo: "1",
        analise: analise({ risco: "sem_historico" }),
      }),
      posicao({ produto: "p4", filial: "f2", saldo: "3", estoque: "normal" }),
    ],
    ordens: [
      ordem({
        id: "4812",
        produto: "p1",
        filial: "f1",
        fornecedor: "s1",
        comprada: "2026-12-01",
        unidadeCompra: "KG",
        pedida: "100",
        recebida: "0",
        pendente: "100",
        convertido: "100",
        entregas: [
          {
            id: "e1",
            data: "2026-12-10",
            situacao: "pendente",
            quantidade: "60",
          },
          {
            id: "e2",
            data: "2026-12-20",
            situacao: "pendente",
            quantidade: "40",
          },
        ],
      }),
      ordem({
        id: "4813",
        produto: "p1",
        filial: "f3",
        fornecedor: null,
        comprada: "2026-11-20",
        unidadeCompra: "BARRA",
        pedida: "4",
        recebida: "2",
        pendente: "2",
        convertido: null,
        situacao: "parcial",
        entregas: [
          { id: "e3", data: null, situacao: "pendente", quantidade: "2" },
        ],
      }),
      ordem({
        id: "4700",
        produto: "p1",
        filial: "f2",
        fornecedor: "s2",
        comprada: "2026-10-02",
        unidadeCompra: "KG",
        pedida: "30",
        recebida: "30",
        pendente: "0",
        convertido: "0",
        situacao: "recebida",
        situacaoOrdem: "recebida",
        estado: "encerrado",
        entregas: [
          {
            id: "e4",
            data: "2026-10-09",
            situacao: "recebida",
            quantidade: "30",
          },
        ],
      }),
    ],
  }
  const resultado: PainelComercial = {
    ...base,
    precos,
    ofertas,
    fornecedoresBloqueados: [],
    fonteOfertas: "relacao",
    podePlanejar: true,
    podeAprovar: true,
    ...extra,
  }
  return resultado
}
