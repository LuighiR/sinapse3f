// Testes da aba Ordens: ordem em lote, recebimento parcial, detalhes e conversão.
// Executar na raiz do frontend: node --test app/dashboard/compras/ordens-ui.test.ts
import assert from "node:assert/strict"
import { register } from "node:module"
import { test } from "node:test"

register("./teste-tsx.mjs", import.meta.url)

const calc = await import("./ordens-calculo.ts")
const { createElement } = await import("react")
const { renderToStaticMarkup } = await import("react-dom/server")
const { ordem, painel } = await import("./comercial.fixture.ts")

function html(elemento: unknown) {
  return renderToStaticMarkup(elemento as never).replace(/\u00a0/g, " ")
}

function cenario() {
  return painel({
    hoje: HOJE,
    fornecedores: [
      { id: "s1", nome: "Aços do Sul" },
      { id: "s2", nome: "Metalúrgica Pampa", ativo: true },
      { id: "s3", nome: "Fornecedor Inativo", ativo: false },
    ],
    fornecedoresBloqueados: [{ produto: "p2", fornecedor: "s1" }],
  } as never)
}

const HOJE = "2026-12-14"
const propostaBase = {
  id: "abcdef1234567890",
  revisao: 3,
  filial: "f1",
  fornecedor: "s2",
  previsao: "2026-12-20",
  itens: [
    { produto: "p1", quantidade: 2, fornecedor: "s1", precoCompra: 10.5 },
    { produto: "p2", quantidade: 5 },
    { produto: "p3", quantidade: 1.5, fornecedor: null, precoCompra: null },
  ],
}

test("lerDecimal aceita vírgula, ponto e milhar e recusa zero, excesso de casas e limite", () => {
  assert.deepEqual(calc.lerDecimal(""), { valor: null, erro: null })
  assert.deepEqual(calc.lerDecimal("  "), { valor: null, erro: null })
  assert.deepEqual(calc.lerDecimal("12,5"), { valor: 12.5, erro: null })
  assert.deepEqual(calc.lerDecimal("0.000001"), { valor: 0.000001, erro: null })
  assert.deepEqual(calc.lerDecimal("1.234,5"), { valor: 1234.5, erro: null })
  assert.deepEqual(calc.lerDecimal("1.500"), { valor: 1500, erro: null })
  assert.match(calc.lerDecimal("0").erro ?? "", /maior que zero/)
  assert.match(calc.lerDecimal("-1").erro ?? "", /números/)
  assert.match(calc.lerDecimal("1,2345678").erro ?? "", /6 casas/)
  assert.match(calc.lerDecimal("1000000000").erro ?? "", /limite/)
  assert.match(calc.lerDecimal("abc").erro ?? "", /números/)
})

test("textoDecimal remove ruído e usa vírgula", () => {
  assert.equal(calc.textoDecimal(10.5), "10,5")
  assert.equal(calc.textoDecimal(0.000001), "0,000001")
  assert.equal(calc.textoDecimal(null), "")
  assert.equal(calc.textoDecimal(2), "2")
})

test("subtotais e total nunca inventam valor quando falta preço", () => {
  assert.equal(calc.subtotalLinha("2", "10,50"), 21)
  assert.equal(calc.subtotalLinha("1,5", "3,333333"), 5)
  assert.equal(calc.subtotalLinha("2", ""), null)
  assert.equal(calc.subtotalLinha("", "10"), null)
  assert.equal(calc.subtotalLinha("0", "10"), null)

  const completo = calc.resumoValores([
    { quantidade: "2", precoCompra: "10,50" },
    { quantidade: "0,5", precoCompra: "10" },
  ])
  assert.deepEqual(completo, {
    somaConhecida: 26,
    comPreco: 2,
    totalItens: 2,
    completo: true,
    total: 26,
  })
  assert.match(calc.textoResumoValores(completo), /^Total da ordem: R\$ 26,00$/)

  const parcial = calc.resumoValores([
    { quantidade: "2", precoCompra: "10,50" },
    { quantidade: "5", precoCompra: "" },
  ])
  assert.equal(parcial.total, null)
  assert.equal(parcial.completo, false)
  assert.equal(parcial.somaConhecida, 21)
  assert.equal(parcial.comPreco, 1)
  assert.match(
    calc.textoResumoValores(parcial),
    /^Total parcial: R\$ 21,00 — 1 de 2 itens com preço/
  )

  const vazio = calc.resumoValores([{ quantidade: "2", precoCompra: "" }])
  assert.equal(vazio.total, null)
  assert.match(calc.textoResumoValores(vazio), /^Total indisponível/)
})

test("resumo de ordem persistida usa preço por unidade de compra e ignora ausente", () => {
  assert.equal(calc.subtotalOrdem({ pedida: "2", precoCompra: "10.5" }), 21)
  assert.equal(calc.subtotalOrdem({ pedida: "2", precoCompra: null }), null)
  assert.equal(calc.subtotalOrdem({ pedida: "2" }), null)
  const r = calc.resumoValoresOrdem([
    { pedida: "2", precoCompra: "10.5" },
    { pedida: "5", precoCompra: null },
  ])
  assert.equal(r.total, null)
  assert.equal(r.comPreco, 1)
  assert.equal(r.totalItens, 2)
})

test("dataISOValida distingue data real de data inexistente e formato inválido", () => {
  assert.equal(calc.dataISOValida("2026-12-14"), true)
  assert.equal(calc.dataISOValida("2026-02-30"), false)
  assert.equal(calc.dataISOValida("14/12/2026"), false)
  assert.equal(calc.dataISOValida(""), false)
})

test("produtosDaFilial mantém a ordem do catálogo e só oferece produtos com posição na filial", () => {
  const dados = cenario()
  assert.deepEqual(
    calc.produtosDaFilial(dados, "f1").map((p: { id: string }) => p.id),
    ["p1", "p2", "p3"]
  )
  assert.deepEqual(
    calc.produtosDaFilial(dados, "f2").map((p: { id: string }) => p.id),
    ["p1", "p4"]
  )
  assert.deepEqual(calc.produtosDaFilial(dados, "f9"), [])
})

test("edição de linhas adiciona produto livre, remove sem zerar e atualiza só a linha alvo", () => {
  const dados = cenario()
  const disponiveis = calc.produtosDaFilial(dados, "f1")
  let linhas = [calc.linhaVazia("l1", "p1")]
  linhas = calc.adicionarLinha(linhas, "l2", disponiveis)
  assert.equal(linhas.length, 2)
  assert.equal(linhas[1].produto, "")
  linhas = calc.atualizarLinha(linhas, "l2", "produto", "p2")
  linhas = calc.atualizarLinha(linhas, "l2", "quantidade", "3,5")
  assert.equal(linhas[1].quantidade, "3,5")
  assert.equal(linhas[0].quantidade, "")
  linhas = calc.adicionarLinha(linhas, "l3", disponiveis)
  assert.equal(linhas[2].produto, "")
  linhas = calc.removerLinha(linhas, "l2")
  assert.deepEqual(
    linhas.map((l: { chave: string }) => l.chave),
    ["l1", "l3"]
  )
  const unica = calc.removerLinha([calc.linhaVazia("l1", "p1")], "l1")
  assert.equal(unica.length, 1)
})

test("fornecedor sem campo ativo é elegível; só ativo=false é inativo", () => {
  assert.equal(calc.fornecedorInativo({}), false)
  assert.equal(calc.fornecedorInativo({ ativo: null }), false)
  assert.equal(calc.fornecedorInativo({ ativo: true }), false)
  assert.equal(calc.fornecedorInativo({ ativo: false }), true)
})

test("validarOrdemLote monta o contrato com cabeçalho e herança de previsão", () => {
  const dados = cenario()
  const entrada = {
    filial: "f1",
    fornecedor: "s2",
    emissao: "2026-12-14",
    data: "2026-12-20",
    condicaoPagamento: "  30 dias  ",
    linhas: [
      { chave: "a", produto: "p1", quantidade: "2", precoCompra: "10,50", data: "" },
      { chave: "b", produto: "p2", quantidade: "0,5", precoCompra: "4", data: "2026-12-22" },
    ],
  }
  const { comando, erros } = calc.validarOrdemLote(dados, entrada, HOJE)
  assert.deepEqual(erros, [])
  assert.deepEqual(comando, {
    tipo: "ordemLote",
    filial: "f1",
    fornecedor: "s2",
    emissao: "2026-12-14",
    data: "2026-12-20",
    condicaoPagamento: "30 dias",
    itens: [
      { produto: "p1", quantidade: 2, precoCompra: 10.5, data: null },
      { produto: "p2", quantidade: 0.5, precoCompra: 4, data: "2026-12-22" },
    ],
  })

  const semPreco = calc.validarOrdemLote(
    dados,
    {
      ...entrada,
      linhas: [{ chave: "a", produto: "p1", quantidade: "2", precoCompra: "", data: "" }],
    },
    HOJE
  )
  assert.equal(semPreco.comando, null)
  assert.ok(semPreco.erros.some((e: { campo: string; mensagem: string }) => e.campo === "itens" && /preço/i.test(e.mensagem)))

  const herdeiro = calc.validarOrdemLote(
    dados,
    { ...entrada, data: null, condicaoPagamento: "   ", linhas: [entrada.linhas[0]] },
    HOJE
  )
  assert.deepEqual(herdeiro.erros, [])
  assert.equal(herdeiro.comando?.data, null)
  assert.equal(herdeiro.comando?.condicaoPagamento, null)
})

test("validarOrdemLote aceita fornecedor legado sem ativo e exige fornecedor ativo", () => {
  const dados = cenario()
  const base = {
    filial: "f1",
    emissao: "2026-12-14",
    data: null,
    condicaoPagamento: "",
    linhas: [{ chave: "a", produto: "p1", quantidade: "1", precoCompra: "10", data: "" }],
  }
  const legado = calc.validarOrdemLote(dados, { ...base, fornecedor: "s1" }, HOJE)
  assert.deepEqual(legado.erros, [])
  assert.equal(legado.comando?.fornecedor, "s1")

  const inativo = calc.validarOrdemLote(dados, { ...base, fornecedor: "s3" }, HOJE)
  assert.equal(inativo.comando, null)
  assert.ok(inativo.erros.some((e: { mensagem: string }) => /inativo/i.test(e.mensagem)))

  const inexistente = calc.validarOrdemLote(dados, { ...base, fornecedor: "s9" }, HOJE)
  assert.ok(inexistente.erros.some((e: { mensagem: string }) => /fornecedor/i.test(e.mensagem)))
})

test("validarOrdemLote bloqueia vínculo desativado, produto de outra filial e repetido", () => {
  const dados = cenario()
  const base = {
    filial: "f1",
    fornecedor: "s1",
    emissao: "2026-12-14",
    data: null,
    condicaoPagamento: "",
  }
  const bloqueado = calc.validarOrdemLote(
    dados,
    {
      ...base,
      linhas: [{ chave: "a", produto: "p2", quantidade: "1", precoCompra: "10", data: "" }],
    },
    HOJE
  )
  assert.equal(bloqueado.comando, null)
  assert.ok(bloqueado.erros.some((e: { mensagem: string }) => /bloqueado/i.test(e.mensagem)))

  const outraFilial = calc.validarOrdemLote(
    dados,
    {
      ...base,
      fornecedor: "s2",
      linhas: [
        { chave: "a", produto: "p4", quantidade: "1", precoCompra: "10", data: "" },
      ],
    },
    HOJE
  )
  assert.equal(outraFilial.comando, null)
  assert.ok(
    outraFilial.erros.some((e: { mensagem: string }) => /filial/i.test(e.mensagem))
  )

  const repetido = calc.validarOrdemLote(
    dados,
    {
      ...base,
      fornecedor: "s2",
      linhas: [
        { chave: "a", produto: "p1", quantidade: "1", precoCompra: "10", data: "" },
        { chave: "b", produto: "p1", quantidade: "2", precoCompra: "10", data: "" },
      ],
    },
    HOJE
  )
  assert.equal(repetido.comando, null)
  assert.ok(repetido.erros.some((e: { mensagem: string }) => /repetido/i.test(e.mensagem)))
})

test("validarOrdemLote valida emissão não futura, previsões nunca anteriores à emissão, limites e quantidade de linhas", () => {
  const dados = cenario()
  const linhaOk = { chave: "a", produto: "p1", quantidade: "1", precoCompra: "10", data: "" }
  const base = {
    filial: "f1",
    fornecedor: "s2",
    emissao: "2026-12-14",
    data: "2026-12-20",
    condicaoPagamento: "",
    linhas: [linhaOk],
  }
  const futura = calc.validarOrdemLote(dados, { ...base, emissao: "2026-12-15" }, HOJE)
  assert.ok(futura.erros.some((e: { campo: string }) => e.campo === "emissao"))

  const geralAntes = calc.validarOrdemLote(dados, { ...base, data: "2026-12-13" }, HOJE)
  assert.ok(geralAntes.erros.some((e: { campo: string }) => e.campo === "data"))

  const itemAntes = calc.validarOrdemLote(
    dados,
    { ...base, linhas: [{ ...linhaOk, data: "2026-12-13" }] },
    HOJE
  )
  assert.ok(itemAntes.erros.some((e: { campo: string }) => e.campo === "itens"))

  const zero = calc.validarOrdemLote(
    dados,
    { ...base, data: null, linhas: [{ ...linhaOk, quantidade: "0" }] },
    HOJE
  )
  assert.ok(zero.erros.some((e: { campo: string }) => e.campo === "itens"))

  const precoZero = calc.validarOrdemLote(
    dados,
    { ...base, data: null, linhas: [{ ...linhaOk, precoCompra: "0" }] },
    HOJE
  )
  assert.ok(precoZero.erros.some((e: { campo: string }) => e.campo === "itens"))

  const seteCasas = calc.validarOrdemLote(
    dados,
    { ...base, data: null, linhas: [{ ...linhaOk, precoCompra: "1,1234567" }] },
    HOJE
  )
  assert.ok(seteCasas.erros.some((e: { campo: string }) => e.campo === "itens"))

  const cem = Array.from({ length: 100 }, (_, i) => ({
    chave: "k" + i,
    produto: "p" + i,
    quantidade: "1",
    precoCompra: "10",
    data: "",
  }))
  const muitos = calc.validarOrdemLote(
    dados,
    {
      ...base,
      data: null,
      linhas: [...cem, { ...linhaOk, chave: "k100", produto: "px" }],
    },
    HOJE
  )
  assert.ok(muitos.erros.some((e: { mensagem: string }) => /100/.test(e.mensagem)))

  const semLinhas = calc.validarOrdemLote(dados, { ...base, data: null, linhas: [] }, HOJE)
  assert.ok(semLinhas.erros.some((e: { campo: string }) => e.campo === "itens"))

  const condicaoLonga = calc.validarOrdemLote(
    dados,
    { ...base, data: null, condicaoPagamento: "x".repeat(121) },
    HOJE
  )
  assert.ok(condicaoLonga.erros.some((e: { campo: string }) => e.campo === "condicao"))
})

test("lerRecebimento: vazio recebe tudo; parcial precisa ser positivo e caber na parcela", () => {
  assert.deepEqual(calc.lerRecebimento("", "60"), { quantidade: null, erro: null })
  assert.deepEqual(calc.lerRecebimento("20", "60"), { quantidade: 20, erro: null })
  assert.deepEqual(calc.lerRecebimento("20,5", "60"), { quantidade: 20.5, erro: null })
  assert.deepEqual(calc.lerRecebimento("60", "60"), { quantidade: 60, erro: null })
  assert.match(calc.lerRecebimento("60,1", "60").erro ?? "", /parcela/)
  assert.match(calc.lerRecebimento("0", "60").erro ?? "", /maior que zero/)
  assert.match(calc.lerRecebimento("1,1234567", "60").erro ?? "", /6 casas/)
  assert.match(calc.lerRecebimento("10", null).erro ?? "", /parcela/)
  const total = calc.comandoRecebimento("e1", null)
  assert.deepEqual(total, { tipo: "receber", entrega: "e1" })
  assert.equal("quantidade" in total, false)
  assert.deepEqual(calc.comandoRecebimento("e1", 20), {
    tipo: "receber",
    entrega: "e1",
    quantidade: 20,
  })
})

test("agruparOrdens junta itens da mesma OC e preserva a primeira aparição", () => {
  const ordens = [
    ordem({ id: "i1", ordem: "oc500", numero: "500", produto: "p1", filial: "f1" }),
    ordem({ id: "i9", ordem: "oc600", numero: "600", produto: "p3", filial: "f1" }),
    ordem({ id: "i2", ordem: "oc500", numero: "500", produto: "p2", filial: "f1" }),
  ]
  const grupos = calc.agruparOrdens(ordens)
  assert.deepEqual(
    grupos.map((g: { id: string; numero: string }) => [g.id, g.numero]),
    [
      ["oc500", "500"],
      ["oc600", "600"],
    ]
  )
  assert.equal(grupos[0].itens.length, 2)
  assert.deepEqual(
    grupos[0].itens.map((i: { id: string }) => i.id),
    ["i1", "i2"]
  )
})

test("ocsDaProposta devolve uma OC por fornecedor vinculada e ignora ordens sem vínculo", () => {
  const ordens = [
    ordem({ id: "i1", ordem: "oc500", numero: "500", produto: "p1", filial: "f1", propostaId: "prop-1" }),
    ordem({ id: "i2", ordem: "oc500", numero: "500", produto: "p2", filial: "f1", propostaId: "prop-1" }),
    ordem({ id: "i3", ordem: "oc501", numero: "501", produto: "p3", filial: "f1", propostaId: "prop-1" }),
    ordem({ id: "i4", ordem: "oc600", numero: "600", produto: "p1", filial: "f1" }),
  ]
  const vinculadas = calc.ocsDaProposta(ordens, "prop-1")
  assert.deepEqual(
    vinculadas.map((g: { numero: string }) => g.numero),
    ["500", "501"]
  )
  assert.equal(vinculadas[0].itens.length, 2)
  assert.deepEqual(calc.ocsDaProposta(ordens, "outra"), [])
})

test("filtrarOrdens busca por OC, fornecedor ou produto e devolve a OC inteira", () => {
  const dados = painel({
    fornecedores: [
      { id: "s1", nome: "Aços do Sul" },
      { id: "s2", nome: "Metalúrgica Pampa" },
    ],
    ordens: [
      ordem({ id: "i1", ordem: "oc500", numero: "500", produto: "p1", filial: "f1", fornecedor: "s1", estado: "aberto" }),
      ordem({ id: "i2", ordem: "oc500", numero: "500", produto: "p2", filial: "f1", fornecedor: "s1", estado: "aberto" }),
      ordem({ id: "i3", ordem: "oc600", numero: "600", produto: "p3", filial: "f2", fornecedor: "s2", estado: "encerrado" }),
    ],
  })
  const nomes = (id: string | null) =>
    dados.fornecedores.find((f) => f.id === id)?.nome ?? ""
  const filtroBase = { filial: "", situacao: "", encontrados: null, termo: "", nomeFornecedor: nomes }
  assert.equal(calc.filtrarOrdens(dados.ordens, filtroBase).length, 3)
  assert.deepEqual(
    calc.filtrarOrdens(dados.ordens, { ...filtroBase, encontrados: new Set(["p2"]), termo: "chapa" }).map(
      (o: { id: string }) => o.id
    ),
    ["i1", "i2"]
  )
  assert.deepEqual(
    calc.filtrarOrdens(dados.ordens, { ...filtroBase, encontrados: new Set<string>(), termo: "oc 600" }).map(
      (o: { id: string }) => o.id
    ),
    ["i3"]
  )
  assert.deepEqual(
    calc.filtrarOrdens(dados.ordens, { ...filtroBase, encontrados: new Set<string>(), termo: "metalúrgica" }).map(
      (o: { id: string }) => o.id
    ),
    ["i3"]
  )
  assert.deepEqual(
    calc.filtrarOrdens(dados.ordens, { ...filtroBase, encontrados: new Set(["p1", "p2", "p3"]), situacao: "encerrado" }).map(
      (o: { id: string }) => o.id
    ),
    ["i3"]
  )
  assert.deepEqual(
    calc.filtrarOrdens(dados.ordens, { ...filtroBase, encontrados: new Set(["p1", "p2", "p3"]), filial: "f1" }).map(
      (o: { id: string }) => o.id
    ),
    ["i1", "i2"]
  )
})

test("gruposConversao agrupa por fornecedor efetivo e explica pendências sem inventar dados", () => {
  const dados = cenario()
  const resultado = calc.gruposConversao(propostaBase, dados)
  assert.deepEqual(resultado.problemas, [])
  assert.equal(resultado.grupos.length, 2)
  assert.equal(resultado.grupos[0].fornecedor, "s1")
  assert.equal(resultado.grupos[0].fornecedorNome, "Aços do Sul")
  assert.deepEqual(
    resultado.grupos[0].itens.map((i: { produto: string }) => i.produto),
    ["p1"]
  )
  assert.equal(resultado.grupos[1].fornecedor, "s2")
  assert.equal(resultado.grupos[1].fornecedorNome, "Metalúrgica Pampa")
  assert.deepEqual(
    resultado.grupos[1].itens.map((i: { produto: string }) => i.produto),
    ["p2", "p3"]
  )
  assert.equal(resultado.grupos[0].itens[0].descricao, "Ferro chato 01")
  assert.equal(resultado.grupos[0].itens[0].unidade, "KG")
  assert.equal(resultado.grupos[0].itens[0].precoCompra, 10.5)
  assert.equal(resultado.grupos[1].itens[1].precoCompra, null)

  const semFornecedor = calc.gruposConversao(
    { ...propostaBase, fornecedor: null, itens: [{ produto: "p1", quantidade: 1 }] },
    dados
  )
  assert.equal(semFornecedor.grupos[0].fornecedor, null)
  assert.ok(semFornecedor.problemas.some((p: string) => /sem fornecedor/i.test(p)))

  const inativo = calc.gruposConversao(
    { ...propostaBase, fornecedor: "s3", itens: [{ produto: "p1", quantidade: 1 }] },
    dados
  )
  assert.ok(inativo.problemas.some((p: string) => /inativo/i.test(p)))

  const bloqueado = calc.gruposConversao(
    { ...propostaBase, fornecedor: "s1", itens: [{ produto: "p2", quantidade: 1 }] },
    dados
  )
  assert.ok(bloqueado.problemas.some((p: string) => /bloqueado/i.test(p)))

  const desconhecido = calc.gruposConversao(
    {
      ...propostaBase,
      fornecedor: "s2",
      itens: [{ produto: "p9", quantidade: 1, fornecedor: "s9" }],
    },
    dados
  )
  assert.ok(desconhecido.problemas.length >= 2)
})

test("estadoInicialConversao preserva preço aprovado e previsão da proposta", () => {
  const estado = calc.estadoInicialConversao(propostaBase, HOJE)
  assert.equal(estado.emissao, HOJE)
  assert.equal(estado.data, "2026-12-20")
  assert.equal(estado.condicaoPagamento, "")
  assert.deepEqual(estado.linhas.p1, { precoCompra: "10,5", data: "" })
  assert.deepEqual(estado.linhas.p2, { precoCompra: "", data: "" })
  assert.deepEqual(estado.linhas.p3, { precoCompra: "", data: "" })
})

test("validarConversao monta o comando sem quantidade, filial ou fornecedor do navegador", () => {
  const dados = cenario()
  const estado = calc.estadoInicialConversao(propostaBase, HOJE)
  estado.condicaoPagamento = "  à vista  "
  estado.linhas.p2.precoCompra = "4,5"
  estado.linhas.p2.data = "2026-12-22"
  estado.linhas.p3.precoCompra = "7"
  const { comando, erros } = calc.validarConversao(
    dados,
    { proposta: propostaBase, ...estado },
    HOJE
  )
  assert.deepEqual(erros, [])
  assert.deepEqual(comando, {
    tipo: "converterProposta",
    propostaId: "abcdef1234567890",
    revisao: 3,
    emissao: HOJE,
    data: "2026-12-20",
    condicaoPagamento: "à vista",
    itens: [
      { produto: "p1", precoCompra: 10.5, data: null },
      { produto: "p2", precoCompra: 4.5, data: "2026-12-22" },
      { produto: "p3", precoCompra: 7, data: null },
    ],
  })
  for (const it of comando!.itens) {
    assert.deepEqual(Object.keys(it).sort(), ["data", "precoCompra", "produto"])
  }
  for (const chave of ["filial", "fornecedor", "quantidade"]) {
    assert.equal(chave in comando!, false, chave)
  }
})

test("validarConversao recusa preço inválido, datas anteriores à emissão e fornecedor com problema", () => {
  const dados = cenario()
  const inicial = calc.estadoInicialConversao(propostaBase, HOJE)
  const base = {
    proposta: propostaBase,
    ...inicial,
    linhas: {
      ...inicial.linhas,
      p2: { precoCompra: "4,5", data: "" },
      p3: { precoCompra: "7", data: "" },
    },
  }
  const semPreco = calc.validarConversao(
    dados,
    { ...base, linhas: { ...base.linhas, p2: { precoCompra: "", data: "" } } },
    HOJE
  )
  assert.equal(semPreco.comando, null)
  assert.ok(semPreco.erros.some((e: { campo: string; mensagem: string }) => e.campo === "itens" && /preço/i.test(e.mensagem)))
  // p1 tem preço aprovado (10,5) e fica travado; a validação de preço
  // informado vale para os itens sem preço aprovado (p2 e p3).
  const precoZero = calc.validarConversao(
    dados,
    { ...base, linhas: { ...base.linhas, p2: { precoCompra: "0", data: "" } } },
    HOJE
  )
  assert.equal(precoZero.comando, null)
  assert.ok(precoZero.erros.some((e: { mensagem: string }) => /maior que zero/.test(e.mensagem)))

  const precoAcima = calc.validarConversao(
    dados,
    { ...base, linhas: { ...base.linhas, p2: { precoCompra: "1000000000", data: "" } } },
    HOJE
  )
  assert.equal(precoAcima.comando, null)
  assert.ok(precoAcima.erros.some((e: { mensagem: string }) => /limite/.test(e.mensagem)))

  const precoLimite = calc.validarConversao(
    dados,
    { ...base, linhas: { ...base.linhas, p2: { precoCompra: "999999999", data: "" } } },
    HOJE
  )
  assert.deepEqual(precoLimite.erros, [])
  assert.equal(precoLimite.comando?.itens[1].precoCompra, 999999999)

  const condicaoLonga = calc.validarConversao(
    dados,
    { ...base, condicaoPagamento: "x".repeat(121) },
    HOJE
  )
  assert.ok(condicaoLonga.erros.some((e: { campo: string }) => e.campo === "condicao"))
  const condicaoLimite = calc.validarConversao(
    dados,
    { ...base, condicaoPagamento: "x".repeat(120) },
    HOJE
  )
  assert.deepEqual(condicaoLimite.erros, [])

  const dataAntes = calc.validarConversao(
    dados,
    { ...base, linhas: { ...base.linhas, p1: { precoCompra: "10,5", data: "2026-12-13" } } },
    HOJE
  )
  assert.equal(dataAntes.comando, null)
  assert.ok(dataAntes.erros.some((e: { campo: string }) => e.campo === "itens"))

  const geralAntes = calc.validarConversao(dados, { ...base, data: "2026-12-13" }, HOJE)
  assert.ok(geralAntes.erros.some((e: { campo: string }) => e.campo === "data"))

  const emissaoFutura = calc.validarConversao(dados, { ...base, emissao: "2026-12-15" }, HOJE)
  assert.ok(emissaoFutura.erros.some((e: { campo: string }) => e.campo === "emissao"))

  const inativa = {
    ...propostaBase,
    fornecedor: "s3",
    itens: [{ produto: "p1", quantidade: 1 }],
  }
  const comProblema = calc.validarConversao(
    dados,
    {
      proposta: inativa,
      ...calc.estadoInicialConversao(inativa, HOJE),
    },
    HOJE
  )
  assert.equal(comProblema.comando, null)
  assert.ok(comProblema.erros.some((e: { mensagem: string }) => /inativo/i.test(e.mensagem)))

  const semItens = calc.validarConversao(
    dados,
    {
      proposta: { ...propostaBase, itens: [] },
      emissao: HOJE,
      data: "",
      condicaoPagamento: "",
      linhas: {},
    },
    HOJE
  )
  assert.equal(semItens.comando, null)
})

test("Simulador: recebimento parcial só envia quantidade quando informada e total permanece sem o campo", () => {
  assert.deepEqual(calc.lerRecebimento("", "40").quantidade, null)
  assert.equal(calc.comandoRecebimento("e2", null).quantidade, undefined)
})

test("OrdemEditorConteudo mostra cabeçalho, linhas editáveis, fornecedor inativo desabilitado e total sem preço", async () => {
  const { OrdemEditorConteudo } = await import("./ordem-editor.tsx")
  const dados = cenario()
  const posicaoInicial = dados.estoque.find(
    (p: { produto: string; filial: string }) => p.produto === "p1" && p.filial === "f1"
  )
  const saida = html(
    createElement(OrdemEditorConteudo, {
      dados,
      filialInicial: "f1",
      posicaoInicial,
      fechar: () => {},
      salvar: async () => {},
    })
  )
  for (const texto of [
    "Filial",
    "Fornecedor",
    "Emissão",
    "Previsão geral de entrega",
    "Condição de pagamento",
    "Item 1",
    "Adicionar produto",
    "Criar ordem simulada",
    "Total indisponível",
  ])
    assert.ok(saida.includes(texto), texto)
  assert.match(saida, /aria-label="Quantidade do item 1"/)
  assert.match(saida, /aria-label="Preço unitário do item 1"/)
  assert.match(saida, /aria-label="Previsão do item 1"/)
  assert.match(saida, /<option[^>]*value="p1"[^>]*selected=""/)
  assert.ok(saida.includes("Ferro chato 01"))
  assert.ok(!saida.includes("Prego 17x27"), "produto de outra filial não deve aparecer")
  const opcaoInativa = saida.match(/<option[^>]*value="s3"[^>]*>[^<]*<\/option>/)?.[0] ?? ""
  assert.match(opcaoInativa, /disabled=""/)
  assert.match(opcaoInativa, /inativo/i)
  assert.match(saida, /aria-label="Remover item 1"[^>]*disabled=""/)
  assert.match(saida, /Obrigatório/)
  assert.ok(!saida.includes('placeholder="Sem preço"'))
  assert.ok(!/NaN|undefined/.test(saida))

  const vazia = html(
    createElement(OrdemEditorConteudo, {
      dados,
      filialInicial: "f1",
      fechar: () => {},
      salvar: async () => {},
    })
  )
  assert.match(vazia, /<option[^>]*value=""[^>]*selected=""/)

  const comOc = {
    ...dados,
    ordens: [
      ordem({
        id: "oc-ab",
        ordem: "oc481",
        numero: "481",
        produto: "p1",
        filial: "f1",
        fornecedor: "s1",
        pendente: "12",
        unidadeCompra: "KG",
        estado: "aberto",
        entregas: [{ id: "e-ab", data: "2026-12-10", situacao: "pendente", quantidade: "12" }],
      }),
      ordem({
        id: "oc-ind",
        ordem: "oc482",
        numero: "482",
        produto: "p1",
        filial: "f1",
        fornecedor: "s2",
        pendente: "5",
        unidadeCompra: "KG",
        estado: "indeterminado",
        entregas: [],
      }),
      ordem({
        id: "oc-enc",
        ordem: "oc483",
        numero: "483",
        produto: "p1",
        filial: "f1",
        fornecedor: "s1",
        pendente: "0",
        estado: "encerrado",
        entregas: [],
      }),
      ordem({
        id: "oc-f2",
        ordem: "oc484",
        numero: "484",
        produto: "p1",
        filial: "f2",
        fornecedor: "s1",
        pendente: "3",
        estado: "aberto",
        entregas: [],
      }),
    ],
  }
  const saidaOc = html(
    createElement(OrdemEditorConteudo, {
      dados: comOc,
      filialInicial: "f1",
      posicaoInicial,
      fechar: () => {},
      salvar: async () => {},
      abrirOrdem: () => {},
    })
  )
  assert.match(saidaOc, /já tem ordem de compra em aberto nesta filial/i)
  assert.ok(saidaOc.includes("OC 481"))
  assert.ok(saidaOc.includes("Abrir OC 481"))
  assert.ok(saidaOc.includes("OC 482"))
  assert.ok(saidaOc.includes("situação a conferir"))
  assert.ok(!saidaOc.includes("OC 483"))
  assert.ok(!saidaOc.includes("OC 484"))
})

test("TabelaOrdens agrupa itens da mesma OC, resume pendente por unidade e mostra vínculo com proposta", async () => {
  const { TabelaOrdens } = await import("./tabela-ordens.tsx")
  const dados = painel({
    fornecedores: [
      { id: "s1", nome: "Aços do Sul" },
      { id: "s2", nome: "Metalúrgica Pampa" },
    ],
    ordens: [
      ordem({
        id: "i1",
        ordem: "oc500",
        numero: "500",
        produto: "p1",
        filial: "f1",
        fornecedor: "s1",
        comprada: "2026-12-14",
        emissao: "2026-12-14",
        unidadeCompra: "KG",
        pedida: "2",
        recebida: "0",
        pendente: "2",
        convertido: "2",
        precoCompra: "10.5",
        condicaoPagamento: "30 dias",
        propostaId: "abcdef1234567890",
        previsaoGeral: "2026-12-20",
      }),
      ordem({
        id: "i2",
        ordem: "oc500",
        numero: "500",
        produto: "p2",
        filial: "f1",
        fornecedor: "s1",
        comprada: "2026-12-14",
        emissao: "2026-12-14",
        unidadeCompra: "UN",
        pedida: "5",
        recebida: "0",
        pendente: "5",
        convertido: "5",
        precoCompra: null,
        condicaoPagamento: "30 dias",
        propostaId: "abcdef1234567890",
        previsaoGeral: "2026-12-20",
      }),
      ordem({
        id: "i3",
        ordem: "oc600",
        numero: "600",
        produto: "p3",
        filial: "f1",
        fornecedor: null,
        comprada: "2026-11-01",
        unidadeCompra: "UN",
        pedida: "1",
        recebida: "1",
        pendente: "0",
        convertido: "0",
        situacao: "recebida",
        situacaoOrdem: "recebida",
        estado: "encerrado",
        entregas: [
          { id: "e9", data: "2026-11-05", situacao: "recebida", quantidade: "1", recebidaEm: "2026-11-04" },
        ],
      }),
    ],
  })
  const saida = html(
    createElement(TabelaOrdens, {
      dados,
      ordens: dados.ordens,
      abrirOrdem: () => {},
    })
  )
  assert.equal((saida.match(/>OC 500</g) ?? []).length, 1, "OC com dois itens aparece uma vez")
  assert.equal((saida.match(/>OC 600</g) ?? []).length, 1)
  assert.ok(saida.includes("2 itens"))
  assert.ok(saida.includes("2 kg · 5 un"))
  assert.ok(saida.includes("Proposta #abcdef12"))
  assert.ok(saida.includes("Aços do Sul"))
  assert.ok(saida.includes("Sem fornecedor"))
  assert.ok(!/NaN|undefined/.test(saida))
})

test("DetalhesConteudo mostra cabeçalho completo da OC, itens, preços, totais e recebimento", async () => {
  const { DetalhesConteudo } = await import("./detalhes.tsx")
  const dados = painel({
    fornecedores: [
      { id: "s1", nome: "Aços do Sul" },
      { id: "s2", nome: "Metalúrgica Pampa" },
    ],
    ordens: [
      ordem({
        id: "i1",
        ordem: "oc500",
        numero: "500",
        produto: "p1",
        filial: "f1",
        fornecedor: "s1",
        comprada: "2026-12-14",
        emissao: "2026-12-14",
        unidadeCompra: "KG",
        pedida: "2",
        recebida: "1",
        pendente: "1",
        convertido: "1",
        precoCompra: "10.5",
        condicaoPagamento: "30 dias",
        propostaId: "abcdef1234567890",
        previsaoGeral: "2026-12-20",
        estado: "aberto",
        entregas: [
          { id: "e1", data: "2026-12-10", situacao: "recebida", quantidade: "1", recebidaEm: "2026-12-09" },
          { id: "e2", data: "2026-12-20", situacao: "pendente", quantidade: "1" },
        ],
      }),
      ordem({
        id: "i2",
        ordem: "oc500",
        numero: "500",
        produto: "p2",
        filial: "f1",
        fornecedor: "s1",
        comprada: "2026-12-14",
        emissao: "2026-12-14",
        unidadeCompra: "UN",
        pedida: "5",
        recebida: "0",
        pendente: "5",
        convertido: "5",
        precoCompra: null,
        condicaoPagamento: "30 dias",
        propostaId: "abcdef1234567890",
        previsaoGeral: "2026-12-20",
        estado: "aberto",
        entregas: [{ id: "e3", data: null, situacao: "pendente", quantidade: "5" }],
      }),
      ordem({
        id: "i9",
        ordem: "oc900",
        numero: "900",
        produto: "p4",
        filial: "f2",
        fornecedor: "s2",
        comprada: "2026-10-01",
        unidadeCompra: "KG",
        pedida: "1",
        recebida: "1",
        pendente: "0",
        estado: "encerrado",
      }),
    ],
  })
  const saida = html(
    createElement(DetalhesConteudo, {
      dados,
      detalhe: { ordem: "oc500" },
      fechar: () => {},
      abrir: () => {},
    })
  )
  for (const texto of [
    "OC 500",
    "Aços do Sul",
    "Matriz",
    "Emissão",
    "14/12/2026",
    "Condição de pagamento",
    "30 dias",
    "Previsão geral",
    "20/12/2026",
    "Proposta #abcdef12",
    "Ferro chato 01",
    "Chapa galvanizada",
    "R$ 10,50",
    "R$ 21,00",
    "Preço não informado",
    "Total parcial",
    "1 de 2",
    "Recebida em 09/12/2026",
  ])
    assert.ok(saida.includes(texto), texto)
  assert.ok(!saida.includes("Prego 17x27"), "OC de outro número não entra")
  assert.ok((saida.match(/Receber parcela/g) ?? []).length >= 2)
  assert.ok(!/NaN|undefined/.test(saida))
})

test("DetalhesConteudo tolera OC legada sem campos novos e respeita modo somente leitura", async () => {
  const { DetalhesConteudo } = await import("./detalhes.tsx")
  const legado = ordem({
    id: "l1",
    ordem: "oc700",
    numero: "700",
    produto: "p1",
    filial: "f2",
    fornecedor: null,
    comprada: "2026-10-02",
    unidadeCompra: "KG",
    pedida: "30",
    recebida: "30",
    pendente: "0",
    convertido: "0",
    estado: "encerrado",
    entregas: [
      { id: "e9", data: null, situacao: "recebida", quantidade: "30" },
    ],
  })
  const dados = painel({ editavel: false, ordens: [legado] })
  const saida = html(
    createElement(DetalhesConteudo, {
      dados,
      detalhe: { ordem: "oc700" },
      fechar: () => {},
      abrir: () => {},
    })
  )
  assert.ok(saida.includes("OC 700"))
  assert.ok(saida.includes("Sem previsão"))
  assert.ok(!saida.includes("Receber parcela"))
  assert.ok(!saida.includes("Alterar previsão"))
  assert.ok(!/NaN|undefined/.test(saida))
})

test("ConversaoConteudo agrupa por fornecedor, trava quantidades e pré-preenche preço aprovado", async () => {
  const { ConversaoConteudo } = await import("./conversao-proposta.tsx")
  const dados = cenario()
  const saida = html(
    createElement(ConversaoConteudo, {
      dados,
      proposta: propostaBase,
      fechar: () => {},
      salvar: async () => {},
    })
  )
  assert.ok(saida.includes("Aços do Sul"))
  assert.ok(saida.includes("Metalúrgica Pampa"))
  assert.ok(saida.includes("Ferro chato 01"))
  assert.ok(saida.includes("Chapa galvanizada"))
  assert.ok(saida.includes("2 kg"))
  assert.ok(saida.includes("5 un"))
  assert.match(saida, /travad/i)
  assert.ok(!/aria-label="Quantidade/i.test(saida), "quantidade aprovada não é editável")
  assert.match(saida, /aria-label="Preço unitário de Ferro chato 01"[^>]*value="10,5"/)
  assert.match(saida, /aria-label="Preço unitário de Chapa galvanizada"[^>]*value=""/)
  assert.ok(!saida.includes('placeholder="Sem preço"'))
  assert.ok(saida.includes("Obrigatório"))
  assert.match(saida, /aria-label="Emissão"[^>]*value="2026-12-14"/)
  assert.match(saida, /aria-label="Previsão geral de entrega"[^>]*value="2026-12-20"/)
  assert.ok(saida.includes("Converter em 2 ordens"))
  assert.ok(saida.includes("uma por fornecedor"))
  assert.ok(!/NaN|undefined/.test(saida))
})

test("ConversaoConteudo impede repetição mostrando as OCs já vinculadas", async () => {
  const { ConversaoConteudo } = await import("./conversao-proposta.tsx")
  const dados = painel({
    fornecedores: [
      { id: "s1", nome: "Aços do Sul" },
      { id: "s2", nome: "Metalúrgica Pampa" },
    ],
    ordens: [
      ordem({ id: "i1", ordem: "oc510", numero: "510", produto: "p1", filial: "f1", fornecedor: "s1", propostaId: propostaBase.id }),
      ordem({ id: "i2", ordem: "oc511", numero: "511", produto: "p2", filial: "f1", fornecedor: "s2", propostaId: propostaBase.id }),
      ordem({ id: "i3", ordem: "oc511", numero: "511", produto: "p3", filial: "f1", fornecedor: "s2", propostaId: propostaBase.id }),
    ],
  })
  const saida = html(
    createElement(ConversaoConteudo, {
      dados,
      proposta: propostaBase,
      fechar: () => {},
      salvar: async () => {},
      abrirOrdem: () => {},
    })
  )
  assert.match(saida, /já foi convertida/i)
  assert.ok(saida.includes("OC 510"))
  assert.ok(saida.includes("OC 511"))
  assert.ok(!saida.includes("Converter em 2 ordens"))
  assert.ok(!/aria-label="Preço unitário/.test(saida))
})

test("ConversaoConteudo bloqueia conversão com fornecedor inativo ou item sem fornecedor", async () => {
  const { ConversaoConteudo } = await import("./conversao-proposta.tsx")
  const dados = cenario()
  const inativa = {
    ...propostaBase,
    fornecedor: "s3",
    itens: [{ produto: "p1", quantidade: 1, precoCompra: null }],
  }
  const saida = html(
    createElement(ConversaoConteudo, {
      dados,
      proposta: inativa,
      fechar: () => {},
      salvar: async () => {},
    })
  )
  assert.match(saida, /inativo/i)
  assert.match(saida, /Converter em 1 ordem/)
  assert.match(saida, /<button[^>]*disabled=""[^>]*>Converter em 1 ordem/)
})

test("ConversaoConteudo trava preço negociado aprovado e mantém a filial da proposta travada", async () => {
  const { ConversaoConteudo } = await import("./conversao-proposta.tsx")
  const dados = painel({
    fornecedores: [
      { id: "s1", nome: "Aços do Sul" },
      { id: "s2", nome: "Metalúrgica Pampa" },
      { id: "s3", nome: "Fornecedor Inativo", ativo: false },
    ],
    fornecedoresBloqueados: [{ produto: "p2", fornecedor: "s1" }],
  })
  const saida = html(
    createElement(ConversaoConteudo, {
      dados,
      proposta: { ...propostaBase, filial: "f2" },
      fechar: () => {},
      salvar: async () => {},
    })
  )
  // Filial vem da proposta (f2 = Bagé), sem campo/editável para trocar.
  assert.ok(saida.includes("Bagé"))
  assert.match(saida, /Filial \(travada pela proposta\)/)
  assert.doesNotMatch(saida, /<select[^>]*aria-label="Filial"/)
  assert.ok(!saida.includes("Matriz"))
  // Preço aprovado (p1 = 10,5) fica somente leitura e explicita a trava.
  assert.match(
    saida,
    /aria-label="Preço unitário de Ferro chato 01"[^>]*readOnly=""[^>]*value="10,5"/
  )
  assert.ok(saida.includes("Preço aprovado travado"))
  // Item sem preço aprovado continua editável.
  const inputP2 = saida.match(
    /<input[^>]*aria-label="Preço unitário de Chapa galvanizada"[^>]*>/
  )?.[0] ?? ""
  assert.ok(inputP2)
  assert.ok(!/readOnly=""/.test(inputP2))
  assert.match(inputP2, /value=""/)
  assert.ok(!/NaN|undefined/.test(saida))
})

test("validarConversao ignora edição do preço aprovado e preserva o preço da proposta", () => {
  const dados = cenario()
  const base = {
    proposta: propostaBase,
    ...calc.estadoInicialConversao(propostaBase, HOJE),
  }
  const adulterado = calc.validarConversao(
    dados,
    {
      ...base,
      linhas: {
        ...base.linhas,
        p1: { precoCompra: "999", data: "" },
        p2: { precoCompra: "7,25", data: "" },
        p3: { precoCompra: "8", data: "" },
      },
    },
    HOJE
  )
  assert.deepEqual(adulterado.erros, [])
  assert.equal(adulterado.comando?.itens[0].precoCompra, 10.5)
  assert.equal(adulterado.comando?.itens[1].precoCompra, 7.25)
  // Preço aprovado inválido no snapshot não vira trava nem valor inventado.
  const semAprovado = {
    ...propostaBase,
    itens: [{ produto: "p2", quantidade: 5, fornecedor: "s2", precoCompra: 0 }],
  }
  const negativo = calc.validarConversao(
    dados,
    {
      proposta: semAprovado,
      emissao: HOJE,
      data: "",
      condicaoPagamento: "",
      linhas: { p2: { precoCompra: "-1", data: "" } },
    },
    HOJE
  )
  assert.equal(negativo.comando, null)
})

test("troca de filial com produtos ou valores preenchidos exige confirmação; cancelar preserva tudo", () => {
  const dados = cenario()
  const disponiveis = (filial: string) => calc.produtosDaFilial(dados, filial)
  const original = {
    filial: "f1",
    pendente: null,
    linhas: [
      { chave: "linha-1", produto: "p1", quantidade: "3,5", precoCompra: "10,25", data: "2026-12-20" },
      { chave: "linha-2", produto: "p2", quantidade: "1", precoCompra: "", data: "" },
    ],
  }

  // Solicitar troca com linhas preenchidas: só marca a pendência, nada é limpo.
  const pendente = calc.reduzirTrocaFilial(original, {
    tipo: "solicitar",
    filial: "f2",
    disponiveis: disponiveis("f2"),
    chave: "linha-3",
  })
  assert.equal(pendente.filial, "f1")
  assert.equal(pendente.pendente, "f2")
  assert.deepEqual(pendente.linhas, original.linhas)

  // Cancelar preserva filial, itens, preços e datas.
  const cancelada = calc.reduzirTrocaFilial(pendente, { tipo: "cancelar" })
  assert.deepEqual(cancelada, original)

  // Confirmar limpa as linhas e aplica a nova filial com linha em branco.
  const confirmada = calc.reduzirTrocaFilial(pendente, {
    tipo: "confirmar",
    disponiveis: disponiveis("f2"),
    chave: "linha-3",
  })
  assert.equal(confirmada.filial, "f2")
  assert.equal(confirmada.pendente, null)
  assert.deepEqual(confirmada.linhas, [
    { chave: "linha-3", produto: "", quantidade: "", precoCompra: "", data: "" },
  ])

  // Linhas realmente vazias trocam direto, sem confirmação.
  const vazio = {
    filial: "f1",
    pendente: null,
    linhas: [{ chave: "linha-1", produto: "", quantidade: "", precoCompra: "", data: "" }],
  }
  assert.equal(calc.precisaConfirmarTrocaFilial(vazio.linhas), false)
  const direta = calc.reduzirTrocaFilial(vazio, {
    tipo: "solicitar",
    filial: "f2",
    disponiveis: disponiveis("f2"),
    chave: "linha-2",
  })
  assert.equal(direta.filial, "f2")
  assert.equal(direta.pendente, null)
  assert.equal(direta.linhas[0].produto, "")

  // Qualquer produto ou valor já preenchido exige confirmação.
  for (const linha of [
    { chave: "a", produto: "p1", quantidade: "", precoCompra: "", data: "" },
    { chave: "a", produto: "", quantidade: "2", precoCompra: "", data: "" },
    { chave: "a", produto: "", quantidade: "", precoCompra: "5", data: "" },
    { chave: "a", produto: "", quantidade: "", precoCompra: "", data: "2026-12-20" },
  ])
    assert.equal(calc.precisaConfirmarTrocaFilial([linha]), true)

  // Trocar para a mesma filial não mexe em nada.
  const mesma = calc.reduzirTrocaFilial(original, {
    tipo: "solicitar",
    filial: "f1",
    disponiveis: disponiveis("f1"),
    chave: "linha-9",
  })
  assert.equal(mesma, original)
})

test("OrdemEditorConteudo mostra aviso de confirmação de troca de filial com ações explícitas", async () => {
  const { AvisoTrocaFilial } = await import("./ordem-editor.tsx")
  const dados = cenario()
  const saida = html(
    createElement(AvisoTrocaFilial, {
      dados,
      filialAtual: "f1",
      filialNova: "f2",
      enviando: false,
      onConfirmar: () => {},
      onCancelar: () => {},
    })
  )
  assert.ok(saida.includes("Trocar para Bagé"))
  assert.match(saida, /apaga|limpa/i)
  assert.ok(saida.includes("Manter filial atual"))
  assert.ok(saida.includes("Confirmar troca"))
  assert.match(saida, /role="alertdialog"/)
  const bloqueado = html(
    createElement(AvisoTrocaFilial, {
      dados,
      filialAtual: "f1",
      filialNova: "f2",
      enviando: true,
      onConfirmar: () => {},
      onCancelar: () => {},
    })
  )
  assert.match(bloqueado, /<button[^>]*disabled=""[^>]*>Confirmar troca/)
})
