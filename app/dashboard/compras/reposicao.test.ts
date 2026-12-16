import assert from "node:assert/strict"
import { test } from "node:test"
import type { Analise } from "./analise.ts"
import {
  precoPrincipal,
  type Ordem,
  type Painel,
  type Posicao,
  type Produto,
} from "./modelo.ts"
import {
  LIMITE_SELECAO,
  agrupar,
  bloqueio,
  chave,
  desmarcarVarias,
  gruposDisponiveis,
  ordemAberta,
  ordensEmAberto,
  resolver,
  selecionarVarias,
  separarComOrdem,
} from "./reposicao.ts"

function analise(parcial: Partial<Analise> = {}): Analise {
  return {
    consumo30: null,
    mediaDia: null,
    cobertura: null,
    dias: null,
    dataRuptura: null,
    risco: "estavel",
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

function posicao(
  produto: string,
  filial: string,
  parcial: Partial<Posicao> = {}
): Posicao {
  return {
    produto,
    filial,
    saldo: "10",
    fisico: "10",
    minimo: "5",
    maximo: "20",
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
}

function produto(id: string, grupo: string | null): Produto {
  return {
    id,
    codigo: "C" + id,
    descricao: "Produto " + id,
    unidade: "UN",
    referencia: null,
    barras: null,
    grupo,
  }
}

const nome = (id: string) => ({ m: "Matriz", b: "Bagé" })[id] ?? id

test("agrupa por família em ordem alfabética, sem grupo por último, mantendo a ordem interna", () => {
  const produtos = new Map(
    [
      produto("1", "Tubos"),
      produto("2", null),
      produto("3", "Chapas"),
      produto("4", "Tubos"),
      produto("5", "  "),
    ].map((p) => [p.id, p])
  )
  const lista = [
    posicao("4", "m", { estoque: "baixo", compra: "sem_compra" }),
    posicao("2", "m"),
    posicao("1", "m", { atrasos: 1, compra: "comprado" }),
    posicao("3", "b", { analise: analise({ risco: "zerado" }) }),
    posicao("5", "m"),
  ]
  const grupos = agrupar(lista, produtos)
  assert.deepEqual(
    grupos.map((g) => g.nome),
    ["Chapas", "Tubos", "Sem grupo"]
  )
  assert.deepEqual(
    grupos[1].posicoes.map((p) => p.produto),
    ["4", "1"]
  )
  assert.equal(grupos[1].falta, 1)
  assert.equal(grupos[1].atrasos, 1)
  assert.equal(grupos[0].urgentes, 1)
  // Grupo vazio ou só com espaços conta como sem grupo.
  assert.deepEqual(
    grupos[2].posicoes.map((p) => p.produto),
    ["2", "5"]
  )
  assert.deepEqual(gruposDisponiveis([...produtos.values()]), [
    "Chapas",
    "Tubos",
  ])
})

test("resolve a seleção com objetos novos da API e descarta posições que sumiram", () => {
  const antigo = posicao("1", "m", { saldo: "1" })
  const novo = posicao("1", "m", { saldo: "7" })
  const r = resolver(
    [chave(antigo), "9/m", chave(antigo)],
    [novo, posicao("2", "m")]
  )
  assert.equal(r.posicoes.length, 1)
  assert.equal(r.posicoes[0], novo)
  assert.equal(r.ausentes, 1)
})

test("trava outra filial, o limite e explica o motivo", () => {
  const sel = [posicao("1", "m")]
  assert.equal(bloqueio(sel, posicao("1", "m"), nome), null)
  assert.equal(bloqueio(sel, posicao("2", "m"), nome), null)
  assert.match(bloqueio(sel, posicao("2", "b"), nome) ?? "", /Matriz/)
  const cheia = Array.from({ length: LIMITE_SELECAO }, (_, i) =>
    posicao(String(i), "m")
  )
  assert.match(bloqueio(cheia, posicao("x", "m"), nome) ?? "", /100/)
  // Item já selecionado nunca fica travado, para poder desmarcar.
  assert.equal(bloqueio(cheia, cheia[3], nome), null)
})

test("seleciona visíveis sem misturar filiais, sem duplicar e respeitando o limite", () => {
  const sel = [posicao("1", "m")]
  const ok = selecionarVarias(sel, [posicao("1", "m"), posicao("2", "m")], nome)
  assert.ok("chaves" in ok)
  assert.deepEqual(ok.chaves, ["1/m", "2/m"])

  const mistura = selecionarVarias(
    [],
    [posicao("1", "m"), posicao("2", "b")],
    nome
  )
  assert.ok("erro" in mistura)
  assert.match(mistura.erro, /mais de uma filial/)

  const outra = selecionarVarias(sel, [posicao("3", "b")], nome)
  assert.ok("erro" in outra)
  assert.match(outra.erro, /Matriz/)

  const muitas = Array.from({ length: LIMITE_SELECAO }, (_, i) =>
    posicao(String(i + 10), "m")
  )
  const limite = selecionarVarias(sel, muitas, nome)
  assert.ok("erro" in limite)
  assert.match(limite.erro, /100/)

  assert.deepEqual(
    desmarcarVarias(["1/m", "2/m", "3/m"], [posicao("2", "m")]),
    ["1/m", "3/m"]
  )
})

test("localiza a OC aberta com a próxima parcela da mesma filial", () => {
  const ordem = (
    id: string,
    numero: string,
    filial: string,
    datas: (string | null)[],
    estado: Ordem["estado"] = "aberto"
  ): Ordem => ({
    id,
    ordem: "o" + numero,
    numero,
    produto: "1",
    filial,
    fornecedor: null,
    comprada: null,
    unidadeCompra: "UN",
    pedida: "1",
    recebida: null,
    pendente: "1",
    convertido: "1",
    situacao: null,
    situacaoOrdem: "confirmada",
    estado,
    entregas: datas.map((data, i) => ({
      id: id + i,
      data,
      situacao: "pendente",
      quantidade: "1",
    })),
  })
  const ordens = [
    ordem("a", "10", "m", [null]),
    ordem("b", "11", "m", ["2026-12-20"]),
    ordem("c", "12", "m", ["2026-12-15"], "encerrado"),
    ordem("d", "13", "b", ["2026-12-14"]),
    ordem("e", "14", "m", ["2026-12-18", "2026-12-30"]),
  ]
  const oc = ordemAberta(posicao("1", "m"), ordens)
  assert.deepEqual(oc, {
    numero: "14",
    ordem: "o14",
    data: "2026-12-18",
    outras: 2,
  })
  assert.equal(ordemAberta(posicao("2", "m"), ordens), null)
})

test("ordensEmAberto e separarComOrdem consideram aberto e indeterminado, somam pendentes e ordenam por data", () => {
  const ordem = (
    id: string,
    numero: string,
    produto: string,
    filial: string,
    pendente: string,
    unidadeCompra: string,
    datas: (string | null)[],
    estado: Ordem["estado"] = "aberto"
  ): Ordem => ({
    id,
    ordem: "oc" + numero,
    numero,
    produto,
    filial,
    fornecedor: "s1",
    comprada: "2026-12-01",
    unidadeCompra,
    pedida: "10",
    recebida: "0",
    pendente,
    convertido: pendente,
    situacao: estado === "indeterminado" ? "indeterminada" : "pendente",
    situacaoOrdem: estado === "indeterminado" ? "indeterminada" : "pendente",
    estado,
    entregas: datas.map((data, i) => ({
      id: id + "-" + i,
      data,
      situacao: "pendente",
      quantidade: pendente,
    })),
  })
  const ordens: Ordem[] = [
    ordem("1", "10", "1", "m", "5", "KG", [null]),
    ordem("2", "11", "1", "m", "2", "KG", ["2026-12-20"]),
    ordem("3", "11", "1", "m", "3", "KG", ["2026-12-16"]),
    ordem("4", "12", "1", "m", "4", "UN", ["2026-12-14"], "encerrado"),
    ordem("5", "13", "1", "b", "7", "KG", ["2026-12-12"]),
    ordem("6", "14", "1", "m", "6", "UN", ["2026-12-19"], "indeterminado"),
  ]
  const abertas = ordensEmAberto(posicao("1", "m"), ordens)
  assert.deepEqual(
    abertas.map((o) => ({
      ordem: o.ordem,
      numero: o.numero,
      pendentes: o.pendentes,
      data: o.data,
      aConferir: o.aConferir,
    })),
    [
      {
        ordem: "oc11",
        numero: "11",
        pendentes: [{ quantidade: 5, unidade: "kg" }],
        data: "2026-12-16",
        aConferir: false,
      },
      {
        ordem: "oc14",
        numero: "14",
        pendentes: [{ quantidade: 6, unidade: "un" }],
        data: "2026-12-19",
        aConferir: true,
      },
      {
        ordem: "oc10",
        numero: "10",
        pendentes: [{ quantidade: 5, unidade: "kg" }],
        data: null,
        aConferir: false,
      },
    ]
  )
  const itens = [posicao("1", "m"), posicao("2", "m"), posicao("1", "b")]
  const sep = separarComOrdem(itens, ordens)
  assert.deepEqual(
    sep.comOrdem.map((x) => x.item.produto + "/" + x.item.filial),
    ["1/m", "1/b"]
  )
  assert.deepEqual(
    sep.semOrdem.map((x) => x.produto + "/" + x.filial),
    ["2/m"]
  )
})

test("preço principal da filial prevalece sobre o geral e sem preço é nulo", () => {
  const precos: Painel["precos"] = [
    {
      produto: "1",
      filial: null,
      condicao: "À vista",
      valor: 10,
      principal: true,
    },
    {
      produto: "1",
      filial: "m",
      condicao: "30 dias",
      valor: 12,
      principal: false,
    },
    {
      produto: "1",
      filial: "m",
      condicao: "À vista",
      valor: 11,
      principal: true,
    },
    {
      produto: "2",
      filial: null,
      condicao: "Prazo",
      valor: 5,
      principal: false,
    },
  ]
  assert.equal(precoPrincipal(precos, "1", "m")?.valor, 11)
  assert.equal(precoPrincipal(precos, "1", "b")?.valor, 10)
  assert.equal(precoPrincipal(precos, "2", "m"), null)
  assert.equal(precoPrincipal(precos, "3", "m"), null)
})

test("regra única de preço: só principal positivo e finito, conflito no nível vira nulo", () => {
  const p = (
    produto: string,
    filial: string | null,
    valor: number,
    principal = true
  ): Painel["precos"][number] => ({
    produto,
    filial,
    condicao: "À vista",
    valor,
    principal,
  })
  const precos: Painel["precos"] = [
    // Produto 1: principal da filial zero e NaN são ignorados, vale o geral.
    p("1", "m", 0),
    p("1", "m", Number.NaN),
    p("1", null, 8),
    // Produto 2: dois principais divergentes na filial, sem cair para o geral.
    p("2", "m", 3),
    p("2", "m", 4),
    p("2", null, 9),
    // Produto 3: principais gerais divergentes.
    p("3", null, 1),
    p("3", null, 2),
    // Produto 4: negativo e não principal não contam.
    p("4", null, -5),
    p("4", null, 7, false),
    // Produto 5: duplicado com o mesmo valor não é conflito.
    p("5", "m", 6),
    p("5", "m", 6),
  ]
  assert.equal(precoPrincipal(precos, "1", "m")?.valor, 8)
  assert.equal(precoPrincipal(precos, "2", "m"), null)
  assert.equal(precoPrincipal(precos, "2", "b")?.valor, 9)
  assert.equal(precoPrincipal(precos, "3", "m"), null)
  assert.equal(precoPrincipal(precos, "4", "m"), null)
  assert.equal(precoPrincipal(precos, "5", "m")?.valor, 6)
  // Sem filial, só o geral.
  assert.equal(precoPrincipal(precos, "2", null)?.valor, 9)
  assert.equal(precoPrincipal(precos, "5", undefined), null)
  assert.equal(precoPrincipal(undefined, "1", "m"), null)
})
