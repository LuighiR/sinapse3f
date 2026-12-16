import assert from "node:assert/strict"
import { describe, it } from "node:test"

import type { Analise } from "./analise.ts"
import type { Painel, Posicao } from "./modelo.ts"
import {
  agruparPorFornecedor,
  alterarFornecedorPadrao,
  aplicarPadraoEmTodas,
  bloqueiosFornecedores,
  definirFornecedorItem,
  definirPrecoItem,
  diasEntre,
  dividirPorFornecedor,
  executarConversao,
  fornecedorConfirmado,
  fornecedorEfetivo,
  lerPreco,
  montarEntrada,
  lerQuantidade,
  podeConverter,
  precoPrincipal,
  prazoProposta,
  propostaConversao,
  quantidadeInicial,
  resumir,
  simularItem,
  somarDias,
  textoPreco,
  textoQuantidade,
  totaisCusto,
  totaisProposta,
  validar,
  type Rascunho,
} from "./propostas-calculo.ts"

const HOJE = "2026-12-13"

function analise(extra: Partial<Analise> = {}): Analise {
  return {
    consumo30: 60,
    mediaDia: 2,
    cobertura: 5,
    dias: 5,
    dataRuptura: null,
    risco: "mes",
    aCaminho: 0,
    sugestao: 40,
    excesso: 0,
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
    ...extra,
  }
}

function posicao(
  produto: string,
  filial: string,
  extra: Partial<Posicao> = {},
  dadosAnalise: Partial<Analise> = {}
): Posicao {
  return {
    produto,
    filial,
    saldo: "10",
    minimo: "15",
    maximo: "50",
    reservado: "0",
    atualizado: null,
    estocado: true,
    estoque: "baixo",
    compra: "sem_compra",
    atrasos: 0,
    vencida: null,
    proxima: null,
    semData: false,
    dadosIncompletos: false,
    analise: analise(dadosAnalise),
    fisico: "10",
    ...extra,
  }
}

function painel(extra: Partial<Painel> = {}): Painel {
  return {
    demo: true,
    editavel: true,
    hoje: HOJE,
    versao: "1",
    filiais: [
      { id: "f1", nome: "Matriz" },
      { id: "f2", nome: "Bagé" },
    ],
    fornecedores: [
      { id: "s1", nome: "Aços Sul" },
      { id: "s2", nome: "Ferro Norte" },
      { id: "s3", nome: "Metais Leste" },
    ],
    produtos: [
      {
        id: "p1",
        codigo: "100",
        descricao: "Ferro chato",
        unidade: "KG",
        referencia: null,
        barras: null,
        grupo: "Ferros",
      },
      {
        id: "p2",
        codigo: "200",
        descricao: "Parafuso",
        unidade: "UN",
        referencia: null,
        barras: null,
        grupo: null,
      },
      {
        id: "p3",
        codigo: "300",
        descricao: "Produto novo",
        unidade: "kg",
        referencia: null,
        barras: null,
        grupo: null,
      },
    ],
    estoque: [
      posicao("p1", "f1"),
      posicao(
        "p2",
        "f1",
        { saldo: "4", minimo: "10", maximo: "20" },
        {
          mediaDia: 1,
          dias: 4.5,
          sugestao: 16,
        }
      ),
      posicao(
        "p3",
        "f1",
        { saldo: null },
        {
          mediaDia: null,
          dias: null,
          risco: "sem_saldo",
          sugestao: null,
        }
      ),
      posicao("p1", "f2"),
    ],
    ordens: [
      {
        id: "o1",
        ordem: "oc1",
        numero: "4812",
        produto: "p1",
        filial: "f1",
        fornecedor: "s1",
        comprada: "2026-12-01",
        unidadeCompra: "KG",
        pedida: "20",
        recebida: "0",
        pendente: "20",
        convertido: "20",
        situacao: "confirmada",
        situacaoOrdem: "confirmada",
        estado: "aberto",
        entregas: [],
      },
      {
        id: "o2",
        ordem: "oc2",
        numero: "4700",
        produto: "p1",
        filial: "f1",
        fornecedor: "s1",
        comprada: "2026-10-01",
        unidadeCompra: "KG",
        pedida: "20",
        recebida: "20",
        pendente: "0",
        convertido: "0",
        situacao: "recebida",
        situacaoOrdem: "recebida",
        estado: "encerrado",
        entregas: [],
      },
    ],
    podePlanejar: true,
    podeAprovar: true,
    fornecedoresBloqueados: [],
    fonteOfertas: "relacao",
    ofertas: [
      { produto: "p1", fornecedor: "s1", prazoDias: 5 },
      { produto: "p1", fornecedor: "s2", prazoDias: 3 },
      { produto: "p2", fornecedor: "s2", prazoDias: 7 },
      { produto: "p2", fornecedor: "s3", prazoDias: null },
    ],
    precos: [
      {
        produto: "p1",
        filial: null,
        condicao: "À vista",
        valor: 10,
        principal: true,
      },
      {
        produto: "p1",
        filial: "f1",
        condicao: "À vista",
        valor: 12.5,
        principal: true,
      },
      {
        produto: "p1",
        filial: "f1",
        condicao: "30 dias",
        valor: 13,
        principal: false,
      },
      {
        produto: "p2",
        filial: null,
        condicao: "30 dias",
        valor: 2,
        principal: false,
      },
    ],
    ...extra,
  }
}

describe("lerQuantidade", () => {
  it("aceita decimal pt-BR e milhar", () => {
    assert.equal(lerQuantidade("12,5").valor, 12.5)
    assert.equal(lerQuantidade("1.234,5").valor, 1234.5)
    assert.equal(lerQuantidade("1.500").valor, 1500)
    assert.equal(lerQuantidade("999.999.999").valor, 999999999)
    assert.equal(lerQuantidade(" 3 ").valor, 3)
    assert.equal(lerQuantidade("0.5").valor, 0.5)
    assert.equal(lerQuantidade("0,000001").valor, 0.000001)
  })
  it("recusa vazio, zero, negativo, texto, notação e excesso de casas", () => {
    for (const texto of [
      "",
      "0",
      "0,0",
      "-1",
      "abc",
      "1e3",
      "1,2,3",
      "1,1234567",
      "1000000000",
      "NaN",
      "Infinity",
    ]) {
      const lido = lerQuantidade(texto)
      assert.equal(lido.valor, null, texto)
      assert.ok(lido.erro, texto)
    }
  })
  it("formata para o campo sem agrupar milhar", () => {
    assert.equal(textoQuantidade(1234.5), "1234,5")
    assert.equal(textoQuantidade(0.000001), "0,000001")
    assert.equal(textoQuantidade(null), "")
  })
})

describe("datas", () => {
  it("soma e compara dias corridos sem fuso", () => {
    assert.equal(somarDias(HOJE, 3), "2026-12-16")
    assert.equal(somarDias("2026-12-30", 5), "2027-01-04")
    assert.equal(diasEntre(HOJE, "2026-12-16"), 3)
    assert.equal(diasEntre(HOJE, "2026-12-10"), -3)
  })
})

describe("precoPrincipal", () => {
  const dados = painel()
  it("prefere o principal da filial ao geral", () => {
    assert.equal(precoPrincipal(dados, "p1", "f1"), 12.5)
    assert.equal(precoPrincipal(dados, "p1", "f2"), 10)
  })
  it("não escolhe condição arbitrária nem aceita preço zero", () => {
    assert.equal(precoPrincipal(dados, "p2", "f1"), null)
    assert.equal(precoPrincipal(dados, "p3", "f1"), null)
    const zero = painel({
      precos: [
        {
          produto: "p1",
          filial: null,
          condicao: "x",
          valor: 0,
          principal: true,
        },
      ],
    })
    assert.equal(precoPrincipal(zero, "p1", "f1"), null)
  })
})

function painelCom(extra: Record<string, unknown>): Painel {
  return painel(extra as unknown as Partial<Painel>)
}

describe("fornecedor por item, prazo de oferta e escolha manual", () => {
  const dados = painel()
  it("marca o item como a API: relação conhecida, manual ou sem fornecedor", () => {
    assert.equal(fornecedorConfirmado(dados, "p1", "s1"), true)
    assert.equal(fornecedorConfirmado(dados, "p3", "s1"), false)
    assert.equal(fornecedorConfirmado(dados, "p1", null), null)
  })
  it("escolha manual ou item sem oferta não sugere prazo", () => {
    assert.equal(
      prazoProposta(dados, [
        { produto: "p1", fornecedor: "s1" },
        { produto: "p3", fornecedor: "s1" },
      ]),
      null
    )
    assert.equal(prazoProposta(dados, [{ produto: "p3", fornecedor: "s1" }]), null)
    assert.equal(prazoProposta(dados, []), null)
  })
  it("prazo é o maior entre os itens e desconhecido quando falta algum", () => {
    assert.equal(
      prazoProposta(dados, [
        { produto: "p1", fornecedor: "s2" },
        { produto: "p2", fornecedor: "s2" },
      ]),
      7
    )
    assert.equal(prazoProposta(dados, [{ produto: "p2", fornecedor: "s3" }]), null)
    assert.equal(prazoProposta(dados, [{ produto: "p1", fornecedor: null }]), null)
    assert.equal(prazoProposta(dados, [{ produto: "p2", fornecedor: "s1" }]), null)
  })
  it("com divisão, o prazo vem do fornecedor efetivo de cada linha", () => {
    assert.equal(
      prazoProposta(dados, [
        { produto: "p1", fornecedor: "s1" },
        { produto: "p2", fornecedor: "s2" },
      ]),
      7
    )
    const manual = painelCom({
      ofertas: [{ produto: "p1", fornecedor: "s1", prazoDias: 4 }],
    })
    assert.equal(
      prazoProposta(manual, [{ produto: "p1", fornecedor: "s2" }]),
      null
    )
  })
})

describe("simularItem", () => {
  const dados = painel()
  it("calcula nova cobertura e chegada a tempo", () => {
    const item = simularItem(dados, "f1", "p1", 40, somarDias(HOJE, 3))
    assert.equal(item.novaCobertura, 25)
    assert.equal(item.chegada, "a_tempo")
    assert.equal(item.diasChegada, 3)
    assert.equal(item.excesso, 0)
    assert.equal(item.preco, 12.5)
    assert.equal(item.valorExcesso, 0)
    assert.deepEqual(item.ordensAbertas, ["4812"])
    const comIndeterminada = {
      ...dados,
      ordens: [
        ...dados.ordens,
        { ...dados.ordens[0], id: "o-ind", ordem: "oc-ind", numero: "4999", estado: "indeterminado" as const },
      ],
    }
    assert.deepEqual(
      simularItem(comIndeterminada, "f1", "p1", 40, somarDias(HOJE, 3)).ordensAbertas,
      ["4812", "4999"]
    )
  })
  it("entrega no dia da falta conta como risco", () => {
    assert.equal(
      simularItem(dados, "f1", "p1", 40, somarDias(HOJE, 5)).chegada,
      "risco"
    )
    // 4,5 dias acaba no 4º dia.
    assert.equal(
      simularItem(dados, "f1", "p2", 5, somarDias(HOJE, 4)).chegada,
      "risco"
    )
    assert.equal(
      simularItem(dados, "f1", "p2", 5, somarDias(HOJE, 3)).chegada,
      "a_tempo"
    )
  })
  it("excesso e valor a preço de venda", () => {
    const comCompra = painel({
      estoque: [posicao("p1", "f1", {}, { aCaminho: 20 })],
    })
    const item = simularItem(comCompra, "f1", "p1", 40, null)
    assert.equal(item.excesso, 20)
    assert.equal(item.valorExcesso, 250)
    assert.equal(item.chegada, "sem_previsao")
  })
  it("máximo inválido, zero ou mínimo desconhecido deixam o excesso desconhecido", () => {
    for (const extra of [
      { maximo: "10", minimo: "15" },
      { maximo: "0" },
      { maximo: null },
      { minimo: null },
    ]) {
      const d = painel({ estoque: [posicao("p1", "f1", extra)] })
      const item = simularItem(d, "f1", "p1", 40, null)
      assert.equal(item.excesso, null, JSON.stringify(extra))
      assert.equal(item.valorExcesso, null)
      assert.ok(item.pendencias.length > 0)
    }
  })
  it("a caminho desconhecido não vira zero", () => {
    const d = painel({ estoque: [posicao("p1", "f1", {}, { aCaminho: null })] })
    const item = simularItem(d, "f1", "p1", 40, null)
    assert.equal(item.excesso, null)
    assert.equal(item.novaCobertura, null)
  })
  it("saldo desconhecido deixa chegada indeterminada", () => {
    const item = simularItem(dados, "f1", "p3", 10, somarDias(HOJE, 1))
    assert.equal(item.novaCobertura, null)
    assert.equal(item.excesso, null)
    assert.equal(item.chegada, "indeterminado")
    assert.equal(item.preco, null)
  })
  it("sem giro não tem cobertura nem risco", () => {
    const d = painel({
      estoque: [
        posicao("p1", "f1", {}, { mediaDia: 0, dias: null, risco: "sem_giro" }),
      ],
    })
    const item = simularItem(d, "f1", "p1", 10, somarDias(HOJE, 10))
    assert.equal(item.semGiro, true)
    assert.equal(item.novaCobertura, null)
    assert.equal(item.chegada, "a_tempo")
  })
  it("produto fora da filial fica pendente", () => {
    const item = simularItem(dados, "f2", "p2", 10, null)
    assert.equal(item.encontrado, false)
    assert.equal(item.excesso, null)
    assert.ok(item.pendencias.some((p) => /filial/i.test(p)))
  })
  it("expõe o prazo médio do produto na filial, separado do prazo de oferta", () => {
    assert.equal(simularItem(dados, "f1", "p1", 10, null).prazoMedio, null)
    const comPrazo = painel({
      estoque: [posicao("p1", "f1", {}, { prazoMedio: 9.5 })],
    })
    const item = simularItem(comPrazo, "f1", "p1", 10, null)
    assert.equal(item.prazoMedio, 9.5)
    // Produto que mudou de código não herda dado do ID reaproveitado.
    assert.equal(
      simularItem(comPrazo, "f1", "p1", 10, null, "codigo-antigo").prazoMedio,
      null
    )
    // Outra filial não tem o dado.
    assert.equal(simularItem(comPrazo, "f2", "p1", 10, null).prazoMedio, null)
  })
  it("quantidade inicial usa apenas sugestão positiva", () => {
    assert.equal(quantidadeInicial(dados.estoque[0]), "40")
    assert.equal(quantidadeInicial(dados.estoque[2]), "")
    assert.equal(
      quantidadeInicial(posicao("p1", "f1", {}, { sugestao: 0 })),
      ""
    )
    assert.equal(quantidadeInicial(undefined), "")
  })
})

describe("resumir", () => {
  const dados = painel()
  it("separa totais por unidade e marca valor parcial", () => {
    const itens = [
      simularItem(dados, "f1", "p1", 40, null),
      simularItem(dados, "f1", "p3", 2.5, null),
      simularItem(dados, "f1", "p2", 30, null),
    ]
    const resumo = resumir(itens)
    assert.deepEqual(
      resumo.porUnidade.map((u) => [u.unidade, u.quantidade, u.itens]),
      [
        ["kg", 42.5, 2],
        ["un", 30, 1],
      ]
    )
    // p2: 4 + 0 + 30 - 20 = 14 un de excesso, sem preço principal.
    assert.equal(itens[2].excesso, 14)
    assert.equal(resumo.valorExcesso, 0)
    assert.equal(resumo.valorCompleto, false)
    assert.equal(resumo.itensSemValor, 2)
    assert.equal(resumo.exigeJustificativa, true)
    assert.equal(resumo.porUnidade[1].excesso, 14)
    assert.equal(resumo.porUnidade[0].excessoIncompleto, true)
  })
  it("sem excesso e dados completos dispensa justificativa", () => {
    assert.equal(
      resumir([simularItem(dados, "f1", "p1", null, null)]).exigeJustificativa,
      false
    )
    const resumo = resumir([simularItem(dados, "f1", "p1", 40, null)])
    assert.equal(resumo.exigeJustificativa, false)
    assert.equal(resumo.valorCompleto, true)
  })
})

describe("validar", () => {
  const dados = painel()
  const base: Rascunho = {
    filial: "f1",
    fornecedor: "s2",
    previsao: somarDias(HOJE, 3),
    parcial: false,
    justificativa: "",
    itens: [{ produto: "p1", texto: "40", preco: "10,50" }],
  }
  function checar(r: Rascunho, d: Painel = dados) {
    const itens = r.itens.map((i) =>
      simularItem(
        d,
        r.filial,
        i.produto,
        lerQuantidade(i.texto).valor,
        r.previsao
      )
    )
    return validar(d, r, itens, resumir(itens))
  }
  const comAtivos = painelCom({
    fornecedores: [
      { id: "s1", nome: "Aços Sul" },
      { id: "s2", nome: "Ferro Norte", ativo: true },
      { id: "s3", nome: "Metais Leste", ativo: null },
      { id: "s4", nome: "Inativo SA", ativo: false },
    ],
    fornecedoresBloqueados: [{ produto: "p1", fornecedor: "s1" }],
  })
  it("aceita proposta completa", () => {
    assert.deepEqual(checar(base), { salvar: [], enviar: [] })
  })
  it("evita substituir um item do rascunho quando o mesmo ID volta com outro código", () => {
    const item = simularItem(dados, "f1", "p1", 1, null, "codigo-antigo")
    assert.equal(item.encontrado, false)
    assert.equal(item.saldo, null)
    // Nada do produto que hoje ocupa o ID aparece na linha do rascunho.
    assert.equal(item.grupo, null)
    assert.deepEqual(item.ordensAbertas, [])
    assert.equal(item.preco, null)
    assert.equal(item.sugestao, null)
    assert.ok(validar(dados, base, [item], resumir([item])).salvar.length > 0)
  })
  it("fornecedor manual é aceito mesmo quando há ofertas de outros fornecedores", () => {
    // s3 não tem oferta para p1: escolha nova, aceita com aviso a confirmar.
    assert.deepEqual(checar({ ...base, fornecedor: "s3" }), {
      salvar: [],
      enviar: [],
    })
    // Cabeçalho nulo com todas as linhas atribuídas a fornecedores distintos.
    const dividido: Rascunho = {
      ...base,
      fornecedor: null,
      itens: [
        { produto: "p1", texto: "40", fornecedor: "s1", preco: "10,50" },
        { produto: "p2", texto: "5", fornecedor: "s2", preco: "2,50" },
      ],
    }
    assert.deepEqual(checar(dividido), { salvar: [], enviar: [] })
  })
  it("rascunho incompleto é permitido, mas envio exige fornecedor efetivo em cada linha", () => {
    const semFornecedor: Rascunho = { ...base, fornecedor: null }
    const r = checar(semFornecedor)
    assert.deepEqual(r.salvar, [])
    assert.ok(r.enviar.some((e) => /fornecedor/i.test(e)))
    // Uma linha atribuída e outra sem fornecedor: salva, não envia.
    const parcial: Rascunho = {
      ...base,
      fornecedor: null,
      itens: [
        { produto: "p1", texto: "40", fornecedor: "s1", preco: "10,50" },
        { produto: "p2", texto: "5", preco: "2,50" },
      ],
    }
    assert.deepEqual(checar(parcial).salvar, [])
    assert.ok(checar(parcial).enviar.some((e) => /fornecedor/i.test(e)))
    // Linha explícita preenche mesmo com cabeçalho nulo.
    const umaLinha: Rascunho = {
      ...base,
      fornecedor: null,
      itens: [{ produto: "p1", texto: "40", fornecedor: "s1", preco: "10,50" }],
    }
    assert.deepEqual(checar(umaLinha).enviar, [])
    assert.ok(
      checar({ ...base, filial: "inexistente" }).salvar.some((e) =>
        /filial/i.test(e)
      )
    )
  })
  it("fornecedor inexistente, inativo ou com vínculo desativado bloqueia salvar e enviar", () => {
    // Padrão inexistente.
    const inexistente = checar({ ...base, fornecedor: "s9" }, comAtivos)
    assert.ok(inexistente.salvar.some((e) => /fornecedor/i.test(e)))
    assert.ok(inexistente.enviar.some((e) => /fornecedor/i.test(e)))
    // Padrão inativo.
    const inativo = checar({ ...base, fornecedor: "s4" }, comAtivos)
    assert.ok(inativo.salvar.some((e) => /inativo/i.test(e)))
    assert.ok(inativo.enviar.some((e) => /inativo/i.test(e)))
    // Linha com fornecedor inexistente ou inativo, mesmo com padrão válido.
    const linhaInexistente: Rascunho = {
      ...base,
      itens: [{ produto: "p1", texto: "40", fornecedor: "s9" }],
    }
    assert.ok(
      checar(linhaInexistente, comAtivos).salvar.some((e) =>
        /não encontrado/i.test(e)
      )
    )
    const linhaInativa: Rascunho = {
      ...base,
      itens: [{ produto: "p1", texto: "40", fornecedor: "s4" }],
    }
    assert.ok(
      checar(linhaInativa, comAtivos).salvar.some((e) => /inativo/i.test(e))
    )
    // Vínculo explicitamente desativado: s1/p1 bloqueia herdeiros e explícitos.
    const herdado = checar({ ...base, fornecedor: "s1" }, comAtivos)
    assert.ok(herdado.salvar.some((e) => /desativado/i.test(e)))
    assert.ok(herdado.enviar.some((e) => /desativado/i.test(e)))
    const explicito: Rascunho = {
      ...base,
      itens: [{ produto: "p1", texto: "40", fornecedor: "s1" }],
    }
    assert.ok(
      checar(explicito, comAtivos).salvar.some((e) => /desativado/i.test(e))
    )
    // O mesmo fornecedor em outro produto sem bloqueio continua válido.
    const outroProduto: Rascunho = {
      ...base,
      fornecedor: null,
      itens: [
        { produto: "p1", texto: "40", fornecedor: "s2", preco: "10,50" },
        { produto: "p2", texto: "5", fornecedor: "s3", preco: "2,50" },
      ],
    }
    assert.deepEqual(checar(outroProduto, comAtivos), {
      salvar: [],
      enviar: [],
    })
    // Fornecedor sem campo ativo (ou ativo nulo) permanece elegível.
    const semCampo = painelCom({
      fornecedores: [
        { id: "s2", nome: "Ferro Norte" },
        { id: "s3", nome: "Metais Leste", ativo: null },
      ],
    })
    assert.deepEqual(checar({ ...base, fornecedor: "s2" }, semCampo).enviar, [])
  })
  it("bloqueiosFornecedores descreve cada bloqueio com o produto", () => {
    const itens = simularItem(comAtivos, "f1", "p1", 40, base.previsao)
    const lista = bloqueiosFornecedores(
      comAtivos,
      {
        ...base,
        fornecedor: "s4",
        itens: [{ produto: "p1", texto: "40", fornecedor: "s1" }],
      },
      [itens]
    )
    assert.ok(lista.some((b) => b.escopo === "padrao" && /inativo/i.test(b.mensagem)))
    assert.ok(
      lista.some(
        (b) =>
          b.escopo === "item" &&
          b.produto === "p1" &&
          b.motivo === "vinculo_desativado"
      )
    )
  })
  it("envio mantém previsão, justificativa de excesso e produto removido", () => {
    assert.ok(
      checar({ ...base, previsao: somarDias(HOJE, -1) }).enviar.some((e) =>
        /previsão/i.test(e)
      )
    )
    const semPrevisao = checar({ ...base, previsao: null })
    assert.deepEqual(semPrevisao.salvar, [])
    assert.ok(semPrevisao.enviar.some((e) => /previsão/i.test(e)))
    const excesso = { ...base, itens: [{ produto: "p1", texto: "100", preco: "10,50" }] }
    assert.ok(checar(excesso).enviar.some((e) => /justificativa/i.test(e)))
    assert.deepEqual(
      checar({ ...excesso, justificativa: "Promoção" }).enviar,
      []
    )
    assert.ok(checar({ ...excesso, justificativa: "   " }).enviar.length > 0)
  })
  it("preço negociado inválido bloqueia; ausente permite salvar rascunho mas bloqueia envio", () => {
    for (const preco of ["abc", "0", "-1", "1,1234567", "1e3", "1000000000"]) {
      const r = checar({
        ...base,
        itens: [{ produto: "p1", texto: "40", preco }],
      })
      assert.ok(
        r.salvar.some((e) => /preço/i.test(e)),
        "salvar " + preco
      )
      assert.ok(
        r.enviar.some((e) => /preço/i.test(e)),
        "enviar " + preco
      )
    }
    const valido = checar({
      ...base,
      itens: [{ produto: "p1", texto: "40", preco: "10,50" }],
    })
    assert.deepEqual(valido, { salvar: [], enviar: [] })
    const vazio = checar({
      ...base,
      itens: [{ produto: "p1", texto: "40", preco: "" }],
    })
    assert.deepEqual(vazio.salvar, [])
    assert.deepEqual(vazio.enviar, ["Informe o preço de compra de 1 item."])
    const doisSemPreco = checar({
      ...base,
      fornecedor: "s1",
      itens: [
        { produto: "p1", texto: "40", preco: "" },
        { produto: "p2", texto: "5", preco: "   " },
      ],
    })
    assert.deepEqual(doisSemPreco.salvar, [])
    assert.deepEqual(doisSemPreco.enviar, ["Informe o preço de compra de 2 itens."])
  })
  it("aceita previsão hoje", () => {
    assert.deepEqual(checar({ ...base, previsao: HOJE }).enviar, [])
  })
  it("limita itens e duplicidade", () => {
    assert.ok(checar({ ...base, itens: [] }).salvar.length > 0)
    const dup = { ...base, itens: [base.itens[0], base.itens[0]] }
    assert.ok(checar(dup).salvar.length > 0)
    const muitos = {
      ...base,
      itens: Array.from({ length: 101 }, (_, i) => ({
        produto: "x" + i,
        texto: "1",
      })),
    }
    assert.ok(checar(muitos).salvar.some((e) => /100/.test(e)))
  })
})

describe("totaisProposta", () => {
  const item = (extra: Record<string, unknown>) => ({
    produto: "p",
    codigo: "1",
    descricao: "x",
    unidade: "KG",
    quantidade: 10,
    saldo: null,
    minimo: null,
    maximo: null,
    aCaminho: null,
    sugestao: null,
    mediaDia: null,
    dias: null,
    excesso: null,
    preco: null,
    ...extra,
  })
  it("soma snapshot por unidade e não inventa valor sem preço", () => {
    const t = totaisProposta([
      item({ quantidade: 10, excesso: 2, preco: 5 }),
      item({ unidade: "un", quantidade: 3, excesso: 0, preco: null }),
      item({ quantidade: 1.5, excesso: 1, preco: null }),
    ])
    assert.deepEqual(
      t.porUnidade.map((u) => [
        u.unidade,
        u.quantidade,
        u.excesso,
        u.excessoIncompleto,
      ]),
      [
        ["kg", 11.5, 3, false],
        ["un", 3, 0, false],
      ]
    )
    assert.equal(t.valorExcesso, 10)
    assert.equal(t.valorCompleto, false)
    assert.equal(t.itensSemValor, 1)
  })
  it("dados antigos sem excesso ficam incompletos", () => {
    const t = totaisProposta([item({})])
    assert.equal(t.porUnidade[0].excessoIncompleto, true)
    assert.equal(t.valorCompleto, false)
  })
})

describe("montarEntrada", () => {
  it("monta o contrato com fornecedor padrão e item herdando sem preço", () => {
    const entrada = montarEntrada(
      {
        filial: "f1",
        fornecedor: "s1",
        previsao: null,
        parcial: true,
        justificativa: "  motivo ",
        itens: [{ produto: "p1", texto: "1.234,5" }],
      },
      "salvar",
      { id: "x", revisao: 3 }
    )
    assert.deepEqual(entrada, {
      id: "x",
      revisao: 3,
      filial: "f1",
      fornecedor: "s1",
      previsao: null,
      parcial: true,
      justificativa: "motivo",
      itens: [
        { produto: "p1", quantidade: 1234.5, fornecedor: null, precoCompra: null },
      ],
      acao: "salvar",
    })
    const nova = montarEntrada(
      {
        filial: "f1",
        fornecedor: "s1",
        previsao: HOJE,
        parcial: false,
        justificativa: "",
        itens: [],
      },
      "enviar"
    )
    assert.equal("id" in nova, false)
    assert.equal("revisao" in nova, false)
  })
  it("envia substituição por linha, cabeçalho nulo e preço negociado", () => {
    const entrada = montarEntrada(
      {
        filial: "f1",
        fornecedor: null,
        previsao: HOJE,
        parcial: false,
        justificativa: "",
        itens: [
          { produto: "p1", texto: "10", fornecedor: "s1", preco: "10,5" },
          { produto: "p2", texto: "2,5", fornecedor: "s2", preco: "" },
        ],
      },
      "enviar",
      { id: "p", revisao: 7 }
    )
    assert.deepEqual(entrada.itens, [
      { produto: "p1", quantidade: 10, fornecedor: "s1", precoCompra: 10.5 },
      { produto: "p2", quantidade: 2.5, fornecedor: "s2", precoCompra: null },
    ])
    assert.equal(entrada.fornecedor, null)
    assert.equal(entrada.id, "p")
    assert.equal(entrada.revisao, 7)
    assert.equal(entrada.acao, "enviar")
  })
})

describe("fornecedor padrão, substituições, divisão e preço editável", () => {
  const base: Rascunho = {
    filial: "f1",
    fornecedor: "s1",
    previsao: null,
    parcial: false,
    justificativa: "",
    itens: [
      { produto: "p1", texto: "10" },
      { produto: "p2", texto: "5", fornecedor: "s2", preco: "3,50" },
    ],
  }
  it("fornecedor efetivo herda o padrão quando a linha não tem substituição", () => {
    assert.equal(fornecedorEfetivo({}, "s1"), "s1")
    assert.equal(fornecedorEfetivo({ fornecedor: null }, "s1"), "s1")
    assert.equal(fornecedorEfetivo({ fornecedor: undefined }, "s1"), "s1")
    assert.equal(fornecedorEfetivo({ fornecedor: "s2" }, "s1"), "s2")
    assert.equal(fornecedorEfetivo({ fornecedor: "s2" }, null), "s2")
    assert.equal(fornecedorEfetivo({}, null), null)
  })
  it("alternar o fornecedor padrão atualiza linhas herdadas e preserva substituições", () => {
    const trocado = alterarFornecedorPadrao(base, "s3")
    assert.equal(trocado.fornecedor, "s3")
    assert.equal(fornecedorEfetivo(trocado.itens[0], trocado.fornecedor), "s3")
    assert.equal(fornecedorEfetivo(trocado.itens[1], trocado.fornecedor), "s2")
    assert.equal(trocado.itens[1].fornecedor, "s2")
    assert.equal(trocado.itens[1].preco, "3,50")
    const limpo = alterarFornecedorPadrao(base, null)
    assert.equal(fornecedorEfetivo(limpo.itens[0], limpo.fornecedor), null)
    assert.equal(fornecedorEfetivo(limpo.itens[1], limpo.fornecedor), "s2")
  })
  it("escolher fornecedor por linha cria escolha explícita (mesmo igual ao padrão) ou volta a herdar", () => {
    const comSub = definirFornecedorItem(base, "p1", "s3")
    assert.equal(comSub.itens[0].fornecedor, "s3")
    assert.equal(fornecedorEfetivo(comSub.itens[0], comSub.fornecedor), "s3")
    // F1: escolher explicitamente o mesmo id do padrão continua explícito
    // (não é normalizado para herdar) e não acompanha a troca do padrão.
    const igual = definirFornecedorItem(comSub, "p1", "s1")
    assert.equal(igual.itens[0].fornecedor, "s1")
    assert.equal(fornecedorEfetivo(igual.itens[0], igual.fornecedor), "s1")
    const trocado = alterarFornecedorPadrao(igual, "s3")
    assert.equal(trocado.fornecedor, "s3")
    assert.equal(trocado.itens[0].fornecedor, "s1")
    assert.equal(fornecedorEfetivo(trocado.itens[0], trocado.fornecedor), "s1")
    // Linha herdada (null/ausente) segue o novo padrão.
    assert.equal(trocado.itens[1].fornecedor, "s2")
    // Voltar para "usar o padrão" (null) volta a herdar.
    const herdando = definirFornecedorItem(comSub, "p2", null)
    assert.equal(herdando.itens[1].fornecedor, null)
    assert.equal(fornecedorEfetivo(herdando.itens[1], herdando.fornecedor), "s1")
    assert.equal(
      fornecedorEfetivo(alterarFornecedorPadrao(herdando, "s3").itens[1], "s3"),
      "s3"
    )
    // Sem padrão, a linha guarda o fornecedor explícito.
    const semPadrao = definirFornecedorItem(
      alterarFornecedorPadrao(base, null),
      "p1",
      "s2"
    )
    assert.equal(semPadrao.itens[0].fornecedor, "s2")
    assert.equal(fornecedorEfetivo(semPadrao.itens[0], semPadrao.fornecedor), "s2")
    const semNinguem = definirFornecedorItem(semPadrao, "p1", null)
    assert.equal(semNinguem.itens[0].fornecedor, null)
  })
  it("F1: montarEntrada envia o id quando explícito (igual ao padrão) e null quando herda, sem flag forjada", () => {
    const explicitoIgual: Rascunho = {
      ...base,
      itens: [
        { produto: "p1", texto: "10", fornecedor: "s1", preco: "2,5" },
        { produto: "p2", texto: "5", preco: "3,50" },
        { produto: "p3", texto: "1", fornecedor: null },
      ],
    }
    const entrada = montarEntrada(explicitoIgual, "salvar")
    assert.deepEqual(entrada.itens, [
      { produto: "p1", quantidade: 10, fornecedor: "s1", precoCompra: 2.5 },
      { produto: "p2", quantidade: 5, fornecedor: null, precoCompra: 3.5 },
      { produto: "p3", quantidade: 1, fornecedor: null, precoCompra: null },
    ])
    for (const item of entrada.itens) {
      assert.deepEqual(
        Object.keys(item).sort(),
        ["fornecedor", "precoCompra", "produto", "quantidade"]
      )
      assert.equal("fornecedorExplicito" in item, false)
    }
    const json = JSON.stringify(entrada)
    assert.equal(json.includes("fornecedorExplicito"), false)
  })
  it("dividir fixa o fornecedor efetivo de cada linha e libera o cabeçalho sem perder atribuições", () => {
    const dividido = dividirPorFornecedor(base)
    assert.equal(dividido.fornecedor, null)
    assert.equal(dividido.itens[0].fornecedor, "s1")
    assert.equal(dividido.itens[1].fornecedor, "s2")
    assert.equal(dividido.itens[1].preco, "3,50")
    assert.equal(
      fornecedorEfetivo(dividido.itens[0], dividido.fornecedor),
      fornecedorEfetivo(base.itens[0], base.fornecedor)
    )
    // Sem fornecedor padrão, dividir de novo não muda nada.
    const denovo = dividirPorFornecedor(dividido)
    assert.deepEqual(denovo, dividido)
    // Linha sem fornecedor e sem padrão continua sem fornecedor.
    const incompleto: Rascunho = {
      ...base,
      fornecedor: null,
      itens: [{ produto: "p1", texto: "1" }],
    }
    assert.deepEqual(dividirPorFornecedor(incompleto), incompleto)
  })
  it("aplicar padrão em todas as linhas remove substituições e preserva o preço", () => {
    const todas = aplicarPadraoEmTodas(base)
    assert.equal(todas.fornecedor, "s1")
    assert.deepEqual(
      todas.itens.map((i) => [fornecedorEfetivo(i, todas.fornecedor), i.preco]),
      [
        ["s1", undefined],
        ["s1", "3,50"],
      ]
    )
  })
  it("preço editável altera somente a linha e aceita decimal pt-BR", () => {
    const comPreco = definirPrecoItem(base, "p1", "12,75")
    assert.equal(comPreco.itens[0].preco, "12,75")
    assert.equal(comPreco.itens[1].preco, "3,50")
    assert.equal(base.itens[0].preco, undefined)
  })
})

describe("lerPreco e textoPreco", () => {
  it("aceita vazio (sem preço), decimal pt-BR, milhar e até 6 casas", () => {
    assert.deepEqual(lerPreco(""), { valor: null, erro: null })
    assert.deepEqual(lerPreco("   "), { valor: null, erro: null })
    assert.deepEqual(lerPreco("10,5"), { valor: 10.5, erro: null })
    assert.deepEqual(lerPreco("1.234,56"), { valor: 1234.56, erro: null })
    assert.deepEqual(lerPreco("1.500"), { valor: 1500, erro: null })
    assert.deepEqual(lerPreco("0.25"), { valor: 0.25, erro: null })
    assert.deepEqual(lerPreco("0,000001"), { valor: 0.000001, erro: null })
    assert.deepEqual(lerPreco("999999999"), { valor: 999999999, erro: null })
  })
  it("recusa zero, negativo, texto, notação, excesso de casas e acima do limite", () => {
    for (const texto of [
      "0",
      "0,0",
      "-1",
      "abc",
      "1e3",
      "1,2,3",
      "1,1234567",
      "1000000000",
      "NaN",
      "Infinity",
    ]) {
      const lido = lerPreco(texto)
      assert.equal(lido.valor, null, texto)
      assert.ok(lido.erro, texto)
    }
    assert.match(lerPreco("0").erro ?? "", /maior que zero/i)
    assert.match(lerPreco("1,1234567").erro ?? "", /6 casas/i)
  })
  it("formata o preço para o campo sem agrupar milhar", () => {
    assert.equal(textoPreco(10.5), "10,5")
    assert.equal(textoPreco(0.000001), "0,000001")
    assert.equal(textoPreco(null), "")
    assert.equal(textoPreco(undefined), "")
  })
})

describe("valores de custo e resumo agrupado por fornecedor", () => {
  it("totais de custo nunca inventam valor quando falta preço", () => {
    assert.deepEqual(
      totaisCusto([
        { quantidade: 10, precoCompra: 2.5 },
        { quantidade: 3, precoCompra: 1 },
      ]),
      { total: 28, completo: true, comPreco: 2, semPreco: 0, itens: 2 }
    )
    assert.deepEqual(
      totaisCusto([
        { quantidade: 10, precoCompra: 2 },
        { quantidade: 5, precoCompra: null },
      ]),
      { total: 20, completo: false, comPreco: 1, semPreco: 1, itens: 2 }
    )
    assert.deepEqual(
      totaisCusto([{ quantidade: 10, precoCompra: null }]),
      { total: 0, completo: false, comPreco: 0, semPreco: 1, itens: 1 }
    )
    // Quantidade inválida (null) também impede o subtotal.
    assert.deepEqual(
      totaisCusto([{ quantidade: null, precoCompra: 5 }]),
      { total: 0, completo: false, comPreco: 0, semPreco: 1, itens: 1 }
    )
    assert.deepEqual(totaisCusto([]), {
      total: 0,
      completo: false,
      comPreco: 0,
      semPreco: 0,
      itens: 0,
    })
    assert.equal(
      totaisCusto([{ quantidade: 3, precoCompra: 0.1 }]).total,
      0.3
    )
  })
  it("agrupa linhas por fornecedor com quantidades por unidade, custo e pendências", () => {
    const grupos = agruparPorFornecedor([
      {
        produto: "p1",
        codigo: "100",
        descricao: "Ferro",
        unidade: "KG",
        quantidade: 10,
        fornecedor: "s2",
        fornecedorNome: "Ferro Norte",
        precoCompra: 2,
        fornecedorConfirmado: true,
      },
      {
        produto: "p2",
        codigo: "200",
        descricao: "Parafuso",
        unidade: "UN",
        quantidade: 5,
        fornecedor: "s2",
        fornecedorNome: "Ferro Norte",
        precoCompra: null,
        fornecedorConfirmado: false,
      },
      {
        produto: "p3",
        codigo: "300",
        descricao: "Chapa",
        unidade: "KG",
        quantidade: 2,
        fornecedor: "s1",
        fornecedorNome: "Aços Sul",
        precoCompra: 10,
        fornecedorConfirmado: true,
      },
      {
        produto: "p4",
        codigo: "400",
        descricao: "Novo",
        unidade: "KG",
        quantidade: 1,
        fornecedor: null,
        fornecedorNome: null,
        precoCompra: null,
        fornecedorConfirmado: null,
      },
    ])
    assert.deepEqual(
      grupos.map((g) => [g.fornecedor, g.nome]),
      [
        ["s1", "Aços Sul"],
        ["s2", "Ferro Norte"],
        [null, "Sem fornecedor"],
      ]
    )
    const acos = grupos[0]
    assert.equal(acos.itens.length, 1)
    assert.deepEqual(acos.custo, {
      total: 20,
      completo: true,
      comPreco: 1,
      semPreco: 0,
      itens: 1,
    })
    assert.equal(acos.aConfirmar, 0)
    const norte = grupos[1]
    assert.equal(norte.itens.length, 2)
    assert.deepEqual(norte.porUnidade, [
      { unidade: "kg", quantidade: 10 },
      { unidade: "un", quantidade: 5 },
    ])
    assert.deepEqual(norte.custo, {
      total: 20,
      completo: false,
      comPreco: 1,
      semPreco: 1,
      itens: 2,
    })
    assert.equal(norte.aConfirmar, 1)
    const sem = grupos[2]
    assert.equal(sem.aConfirmar, 0)
    assert.equal(sem.custo.comPreco, 0)
    assert.equal(sem.custo.completo, false)
  })
})

describe("conversão de proposta aprovada", () => {
  const aprovada = {
    id: "prop-1",
    revisao: 3,
    status: "aprovada" as const,
    filial: "f1",
    fornecedor: null as string | null,
    previsao: "2026-12-20",
    itens: [
      { produto: "p1", quantidade: 10, fornecedor: "s1", precoCompra: 5 },
      { produto: "p2", quantidade: 2.5, fornecedor: "s2" },
      { produto: "p3", quantidade: 1, fornecedor: null, precoCompra: null },
    ],
  }
  it("monta a proposta de conversão com fornecedor efetivo e preço aprovado", () => {
    const legado = {
      id: "prop-2",
      revisao: 1,
      status: "aprovada" as const,
      filial: "f1",
      fornecedor: "s1",
      previsao: null as string | null,
      itens: [
        { produto: "p1", quantidade: 10 },
        { produto: "p2", quantidade: 3, fornecedor: "s2", precoCompra: null },
      ],
    }
    assert.deepEqual(propostaConversao(legado), {
      id: "prop-2",
      revisao: 1,
      filial: "f1",
      fornecedor: "s1",
      previsao: null,
      itens: [
        { produto: "p1", quantidade: 10, fornecedor: "s1", precoCompra: null },
        { produto: "p2", quantidade: 3, fornecedor: "s2", precoCompra: null },
      ],
    })
    assert.deepEqual(propostaConversao(aprovada).itens[0], {
      produto: "p1",
      quantidade: 10,
      fornecedor: "s1",
      precoCompra: 5,
    })
    assert.equal(propostaConversao(aprovada).itens[1].precoCompra, null)
    assert.equal(propostaConversao(aprovada).itens[2].fornecedor, null)
  })
  it("só permite converter proposta aprovada, sem vínculo e com todas as linhas atribuídas", () => {
    const completa = { ...aprovada, itens: aprovada.itens.slice(0, 2) }
    assert.equal(podeConverter(completa, 0), true)
    for (const status of ["rascunho", "pendente", "recusada"] as const) {
      assert.equal(podeConverter({ ...completa, status }, 0), false, status)
    }
    // Já vinculada a uma OC: impede repetição.
    assert.equal(podeConverter(completa, 1), false)
    // Linha sem fornecedor efetivo ou proposta sem itens.
    assert.equal(podeConverter(aprovada, 0), false)
    assert.equal(podeConverter({ ...completa, itens: [] }, 0), false)
  })
  it("executarConversao só chama o callback com proposta aprovada, uma vez", () => {
    const completa = { ...aprovada, itens: aprovada.itens.slice(0, 2) }
    const chamadas: unknown[] = []
    const cb = (p: unknown) => chamadas.push(p)
    assert.equal(executarConversao({ ...completa, status: "pendente" }, 0, cb, false), false)
    assert.equal(executarConversao({ ...completa, status: "rascunho" }, 0, cb, false), false)
    assert.equal(executarConversao({ ...completa, status: "recusada" }, 0, cb, false), false)
    assert.equal(executarConversao(completa, 1, cb, false), false)
    assert.equal(executarConversao(completa, 0, undefined, false), false)
    assert.equal(executarConversao(completa, 0, cb, true), false)
    assert.equal(chamadas.length, 0)
    assert.equal(executarConversao(completa, 0, cb, false), true)
    assert.deepEqual(chamadas, [propostaConversao(completa)])
    // Segunda chamada com a trava de "já solicitada" não repete.
    assert.equal(executarConversao(completa, 0, cb, true), false)
    assert.equal(chamadas.length, 1)
  })
})
