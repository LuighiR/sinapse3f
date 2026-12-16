// Executar na raiz do frontend: node --test app/dashboard/compras/consulta-produtos.test.ts
import assert from "node:assert/strict"
import { register } from "node:module"
import { test } from "node:test"

register("./teste-tsx.mjs", import.meta.url)

const { painel, MALICIOSO } = await import("./comercial.fixture.ts")
const comercial = await import("./comercial.ts")
const consulta = await import("./consulta-produtos-dados.ts")

test("lista só produtos com posição na filial e busca normalizada", () => {
  const dados = painel()
  const todos = consulta.buscarProdutos(dados, "", "")
  assert.deepEqual(
    todos.map((r) => r.produto.id),
    ["p3", "p2", "p1", "p4"],
    "ordem alfabética pela descrição"
  )
  assert.deepEqual(
    consulta
      .buscarProdutos(dados, "f2", "")
      .map((r) => r.produto.id)
      .sort(),
    ["p1", "p4"]
  )
  assert.deepEqual(
    consulta.buscarProdutos(dados, "", "ACOS").map((r) => r.produto.id),
    ["p1"],
    "busca pelo grupo sem acento"
  )
  assert.deepEqual(
    consulta.buscarProdutos(dados, "", "fc-01").map((r) => r.produto.id),
    ["p1"]
  )
  assert.deepEqual(
    consulta.buscarProdutos(dados, "", "7890001").map((r) => r.produto.id),
    ["p1"]
  )
  const exato = consulta.buscarProdutos(dados, "", "880")
  assert.equal(exato[0].produto.id, "p4", "código exato primeiro")
})

test("situação na filial corrente e a pior entre filiais sem filtro", () => {
  const dados = painel()
  const [matriz] = consulta.buscarProdutos(dados, "f1", "000123")
  assert.equal(matriz.situacao, "atraso")
  assert.equal(matriz.posicao?.filial, "f1")
  const [bage] = consulta.buscarProdutos(dados, "f2", "000123")
  assert.equal(bage.situacao, "falta")
  const [todas] = consulta.buscarProdutos(dados, "", "000123")
  assert.equal(todas.posicao, null)
  assert.equal(
    todas.situacao,
    "falta",
    "Bagé zerada sem compra pesa mais que o atraso"
  )
  assert.equal(todas.filiais, 3)
})

test("preço principal: filial prevalece sobre geral, zero e inválido não contam", () => {
  const dados = painel()
  assert.deepEqual(comercial.precoPrincipal(dados, "p1", "f2"), {
    valor: 9.9,
    condicao: "À vista",
    origem: "filial",
    filial: "f2",
  })
  assert.equal(comercial.precoPrincipal(dados, "p1", "f1")?.origem, "geral")
  assert.equal(comercial.precoPrincipal(dados, "p1", "f1")?.valor, 10.5)
  assert.equal(comercial.precoPrincipal(dados, "p1", "")?.origem, "geral")
  assert.equal(comercial.precoPrincipal(dados, "p2", "f1"), null)
  // Regra única da integração: principal zero não é preço disponível.
  assert.equal(comercial.precoPrincipal(dados, "p3", "f1"), null)
  assert.equal(
    comercial.precoPrincipal(dados, "p3", "f2"),
    null,
    "NaN ignorado"
  )
  assert.equal(
    comercial.precoPrincipal(dados, "p4", "f2"),
    null,
    "dois principais divergentes no mesmo escopo ficam indisponíveis"
  )
  assert.equal(
    comercial.precoPrincipal(painel({ precos: undefined }), "p1", "f1"),
    null
  )
})

test("tabela de preços separa geral e filiais específicas", () => {
  const tabela = consulta.tabelaPrecos(painel(), "p1")
  assert.deepEqual(
    tabela.colunas.map((c) => c.nome),
    ["Geral", "Bagé"]
  )
  assert.deepEqual(tabela.condicoes, ["30 dias", "À vista", "Cartão"])
  assert.deepEqual(tabela.valor("À vista", "f2"), {
    valor: 9.9,
    principal: true,
  })
  assert.equal(tabela.valor("Cartão", null), null)
  assert.equal(consulta.tabelaPrecos(painel(), "p2").condicoes.length, 0)
})

test("estoque por filial mantém zero, desconhecido e total coerente", () => {
  const dados = painel()
  const { linhas, total } = consulta.linhasPorFilial(dados, "p1", "f1")
  assert.deepEqual(
    linhas.map((l) => [l.nome, l.selecionada]),
    [
      ["Matriz", true],
      ["Bagé", false],
      ["Pelotas", false],
    ]
  )
  const bage = linhas[1]
  assert.equal(bage.disponivel, 0)
  assert.equal(bage.fisico, 0)
  const pelotas = linhas[2]
  assert.equal(pelotas.disponivel, null)
  assert.equal(pelotas.maximo, null)
  assert.equal(
    total.disponivel,
    null,
    "um saldo desconhecido deixa o total desconhecido"
  )
  assert.equal(total.aCaminho, 120)
  assert.equal(total.excesso, null)
  const p2 = consulta.linhasPorFilial(dados, "p2", "")
  assert.equal(p2.total.disponivel, 12)
  assert.equal(p2.total.excesso, 4)
  assert.equal(consulta.somar([]), null)
  assert.equal(consulta.somar([0, 0]), 0)
})

test("compras em aberto com atraso, sem previsão e sem conversão", () => {
  const dados = painel()
  const abertas = consulta.comprasAbertas(dados, "p1", "")
  assert.deepEqual(
    abertas.map((c) => c.numero),
    ["4812", "4813"]
  )
  const [atrasada, semData] = abertas
  assert.equal(atrasada.fornecedor, "Aços do Sul")
  assert.equal(atrasada.destino, "Matriz")
  assert.equal(atrasada.pendenteEstoque, 100)
  assert.equal(atrasada.proxima, "2026-12-10")
  assert.equal(atrasada.atrasoDias, 3)
  assert.equal(semData.fornecedor, null)
  assert.equal(semData.pendenteEstoque, null)
  assert.equal(semData.semPrevisao, true)
  assert.equal(semData.proxima, null)
  assert.deepEqual(
    consulta.comprasAbertas(dados, "p1", "f2").map((c) => c.numero),
    []
  )
  assert.deepEqual(consulta.fornecedoresConhecidos(dados, "p1"), [
    { nome: "Aços do Sul", prazoDias: 7 },
    { nome: "Metalúrgica Pampa", prazoDias: null },
  ])
})

test("histórico inclui ordens encerradas de todas as filiais", () => {
  const historico = consulta.historico(painel(), "p1")
  assert.deepEqual(
    historico.map((o) => o.numero),
    ["4812", "4813", "4700"]
  )
})

test("navegação por teclado na lista", () => {
  assert.equal(consulta.mover(0, 3, "ArrowDown"), 1)
  assert.equal(consulta.mover(2, 3, "ArrowDown"), 2)
  assert.equal(consulta.mover(0, 3, "ArrowUp"), 0)
  assert.equal(consulta.mover(1, 3, "Home"), 0)
  assert.equal(consulta.mover(0, 3, "End"), 2)
  assert.equal(consulta.mover(1, 3, "x"), null)
})

test("renderiza a consulta com dados reais da fixture sem inventar valores", async () => {
  const { createElement } = await import("react")
  const { renderToStaticMarkup } = await import("react-dom/server")
  const { ConsultaProdutos } = await import("./consulta-produtos.tsx")
  const chamadas: string[] = []
  const props = {
    dados: painel(),
    filial: "f1",
    busca: "",
    abrir: (produto: string, filial?: string) =>
      chamadas.push("abrir " + produto + " " + filial),
    repor: (produto: string, filial: string) =>
      chamadas.push("repor " + produto + " " + filial),
  }
  const lista = renderToStaticMarkup(createElement(ConsultaProdutos, props))
  assert.match(lista, /Resultados na Matriz/)
  assert.match(lista, /3 produtos/)
  assert.ok(!lista.includes(MALICIOSO), "texto do ERP sempre escapado")
  assert.match(lista, /=HYPERLINK\(&quot;/)
  assert.match(lista, /R\$\s0,00/, "preço zero aparece como zero")
  assert.doesNotMatch(lista, /undefined|NaN|null/)

  const html = renderToStaticMarkup(
    createElement(ConsultaProdutos, { ...props, busca: "fc-01" })
  )
  assert.match(html, /000123/)
  assert.match(html, /R\$\s10,50/)
  assert.match(html, /preço geral/)
  assert.match(html, /Ferros e aços/)
  assert.match(html, /Comparação entre filiais/)
  assert.match(html, /Pelotas/)
  assert.match(html, /Desconhecido/)
  assert.match(html, /OC 4812/)
  assert.match(html, /Atrasada há 3 dias/)
  assert.match(html, /Sem previsão/)
  assert.match(html, /Abrir ficha/)
  assert.match(html, /Ver na reposição/)
  assert.match(html, /Focar busca/)
  assert.match(html, /Específico · Bagé/)
  assert.match(html, /principal/)
  assert.match(
    html,
    /Aços do Sul \(7 dias\), Metalúrgica Pampa \(prazo não informado\)/
  )
  assert.match(html, /Mais 1 compra em aberto para outras filiais/)
  assert.doesNotMatch(html, /undefined|NaN|null/)

  const semPreco = renderToStaticMarkup(
    createElement(ConsultaProdutos, { ...props, busca: "4567" })
  )
  assert.match(semPreco, /Preço indisponível/)
  assert.match(semPreco, /Sem compra em aberto/)

  const vazio = renderToStaticMarkup(
    createElement(ConsultaProdutos, { ...props, busca: "inexistente" })
  )
  assert.match(vazio, /Nenhum produto encontrado/)
  assert.doesNotMatch(vazio, /Abrir ficha/)

  const todas = renderToStaticMarkup(
    createElement(ConsultaProdutos, { ...props, filial: "", busca: "000123" })
  )
  assert.match(todas, /Resultados em todas as filiais/)
  assert.match(todas, /Pior situação/)
  assert.equal(chamadas.length, 0, "render não dispara ações")
})
