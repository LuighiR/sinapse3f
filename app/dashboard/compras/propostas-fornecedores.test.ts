import assert from "node:assert/strict"
import { describe, it } from "node:test"

import {
  contaComoHistorico,
  custoDeCompra,
  dataDaOrdem,
  fornecedorEstaAtivo,
  fornecedorSugerido,
  fornecedoresAtivos,
  motivoBloqueio,
  ofertaDe,
  ordensDaProposta,
  prazoMedioProdutoFilial,
  rankingFornecedores,
  resumirFornecedor,
  rotuloFornecedor,
  temHistoricoNoProduto,
  ultimoCustoReal,
} from "./propostas-fornecedores.ts"

function painel() {
  return {
    fornecedores: [
      { id: "s1", nome: "Aços Sul" },
      { id: "s2", nome: "Ferro Norte", ativo: true },
      { id: "s3", nome: "Metais Leste", ativo: null },
      { id: "s4", nome: "Inativo SA", ativo: false },
    ],
    fornecedoresBloqueados: [{ produto: "p3", fornecedor: "s2" }],
    ofertas: [
      { produto: "p1", fornecedor: "s1", prazoDias: 5 },
      { produto: "p1", fornecedor: "s2", prazoDias: 3 },
      { produto: "p2", fornecedor: "s2", prazoDias: 7 },
      { produto: "p2", fornecedor: "s3", prazoDias: null },
      { produto: "p3", fornecedor: "s4", prazoDias: 1 },
    ],
    ordens: [
      {
        id: "o1",
        ordem: "oc1",
        numero: "4812",
        produto: "p1",
        filial: "f1",
        fornecedor: "s1",
        comprada: "2026-12-05",
        emissao: "2026-12-01",
        unidadeCompra: "KG",
        situacao: "confirmada",
        situacaoOrdem: "confirmada",
        precoCompra: "10.5",
      },
      {
        id: "o2",
        ordem: "oc2",
        numero: "4700",
        produto: "p1",
        filial: "f1",
        fornecedor: "s1",
        comprada: "2026-10-01",
        emissao: null,
        unidadeCompra: "KG",
        situacao: "recebida",
        situacaoOrdem: "recebida",
        precoCompra: "9.75",
      },
      {
        id: "o3",
        ordem: "oc3",
        numero: "4790",
        produto: "p2",
        filial: "f1",
        fornecedor: "s3",
        comprada: "2026-11-25",
        emissao: "2026-11-20",
        unidadeCompra: "BARRA",
        situacao: "parcial",
        situacaoOrdem: "parcial",
        precoCompra: "2.5",
      },
      {
        id: "o4",
        ordem: "oc4",
        numero: "4800",
        produto: "p3",
        filial: "f1",
        fornecedor: "s1",
        comprada: "2026-12-10",
        emissao: "2026-12-10",
        unidadeCompra: "UN",
        situacao: "recebida",
        situacaoOrdem: "recebida",
        precoCompra: "7",
      },
      {
        id: "o5",
        ordem: "oc5",
        numero: "4900",
        produto: "p2",
        filial: "f1",
        fornecedor: "s2",
        comprada: "2026-12-12",
        emissao: "2026-12-12",
        unidadeCompra: "UN",
        situacao: "cancelada",
        situacaoOrdem: "cancelada",
        precoCompra: "1",
      },
      {
        id: "o6",
        ordem: "oc6",
        numero: "4901",
        produto: "p2",
        filial: "f1",
        fornecedor: "s2",
        comprada: "2026-12-02",
        emissao: "2026-12-02",
        unidadeCompra: "UN",
        situacao: "confirmada",
        situacaoOrdem: "confirmada",
        precoCompra: null,
      },
      {
        id: "o7",
        ordem: "oc7",
        numero: "4902",
        produto: "p1",
        filial: "f1",
        fornecedor: "s1",
        comprada: "2026-12-20",
        emissao: "2026-12-20T10:00:00.000Z",
        unidadeCompra: "KG",
        situacao: "recebida",
        situacaoOrdem: "recebida",
        precoCompra: "0",
      },
      {
        id: "o8",
        ordem: "oc8",
        numero: "4903",
        produto: "p1",
        filial: "f2",
        fornecedor: "s2",
        comprada: "2026-12-11",
        emissao: "2026-12-11",
        unidadeCompra: "BARRA",
        situacao: "confirmada",
        situacaoOrdem: "confirmada",
        precoCompra: "8.2",
      },
    ],
    estoque: [
      {
        produto: "p1",
        filial: "f1",
        analise: { prazoMedio: 7 },
      },
      {
        produto: "p2",
        filial: "f1",
        analise: { prazoMedio: null },
      },
    ],
  }
}

describe("elegibilidade e bloqueio de fornecedor", () => {
  const dados = painel()
  it("fornecedor sem campo ativo ou com ativo nulo permanece elegível", () => {
    assert.equal(fornecedorEstaAtivo({ id: "s1", nome: "A" }), true)
    assert.equal(fornecedorEstaAtivo({ id: "s3", nome: "B", ativo: null }), true)
    assert.equal(fornecedorEstaAtivo({ id: "s2", nome: "C", ativo: true }), true)
    assert.equal(fornecedorEstaAtivo({ id: "s4", nome: "D", ativo: false }), false)
    assert.deepEqual(
      fornecedoresAtivos(dados).map((f) => f.id),
      ["s1", "s2", "s3"]
    )
  })
  it("só inexistente, inativo ou vínculo explicitamente desativado bloqueia", () => {
    assert.equal(motivoBloqueio(dados, "p1", "s1"), null)
    assert.equal(motivoBloqueio(dados, "p1", "s3"), null)
    assert.equal(motivoBloqueio(dados, "p1", "s4"), "inativo")
    assert.equal(motivoBloqueio(dados, "p1", "s9"), "inexistente")
    assert.equal(motivoBloqueio(dados, "p3", "s2"), "vinculo_desativado")
    assert.equal(motivoBloqueio(dados, "p3", "s4"), "inativo")
  })
  it("oferta só existe quando o painel informa a relação", () => {
    assert.equal(ofertaDe(dados, "p1", "s1")?.prazoDias, 5)
    assert.equal(ofertaDe(dados, "p1", "s3"), null)
    assert.equal(ofertaDe(dados, "p3", "s1"), null)
  })
  it("sugere fornecedor padrão só quando um único ativo cobre todos os itens com oferta", () => {
    const one = {
      ...dados,
      ofertas: [
        { produto: "p1", fornecedor: "s1", prazoDias: 5 },
        { produto: "p2", fornecedor: "s1", prazoDias: 7 },
      ],
    }
    assert.equal(fornecedorSugerido(one, ["p1", "p2"]), "s1")
    // s2 é o único ativo com oferta para p1 e p2 no painel de teste.
    assert.equal(fornecedorSugerido(dados, ["p1", "p2"]), "s2")
    // Com dois ativos cobrindo tudo, não há sugestão.
    const dois = {
      ...dados,
      ofertas: [
        ...dados.ofertas,
        { produto: "p2", fornecedor: "s1", prazoDias: 4 },
      ],
    }
    assert.equal(fornecedorSugerido(dois, ["p1", "p2"]), null)
    assert.equal(fornecedorSugerido(dados, []), null)
    const semOferta = {
      ...one,
      ofertas: [{ produto: "p1", fornecedor: "s1", prazoDias: 5 }],
    }
    assert.equal(fornecedorSugerido(semOferta, ["p1", "p2"]), null)
    const inativo = {
      ...one,
      fornecedores: [
        { id: "s1", nome: "A", ativo: false },
        { id: "s2", nome: "B", ativo: true },
      ],
    }
    assert.equal(fornecedorSugerido(inativo, ["p1", "p2"]), null)
  })
})

describe("histórico de OCs e último custo real", () => {
  const dados = painel()
  it("conta como histórico somente OCs confirmadas, parciais ou recebidas", () => {
    assert.equal(contaComoHistorico({ situacao: "confirmada" }), true)
    assert.equal(contaComoHistorico({ situacao: "PARCIAL" }), true)
    assert.equal(contaComoHistorico({ situacaoOrdem: "recebida" }), true)
    assert.equal(contaComoHistorico({ situacao: "cancelada", situacaoOrdem: "recebida" }), false)
    assert.equal(contaComoHistorico({ situacao: "pendente" }), false)
    assert.equal(contaComoHistorico({ situacao: null }), false)
    assert.equal(contaComoHistorico({}), false)
    assert.equal(temHistoricoNoProduto(dados.ordens, "p2", "s2"), true)
    assert.equal(temHistoricoNoProduto(dados.ordens, "p3", "s1"), true)
    assert.equal(temHistoricoNoProduto(dados.ordens, "p1", "s3"), false)
  })
  it("custo real ignora ausente, inválido e não positivo", () => {
    assert.equal(custoDeCompra("10.5"), 10.5)
    assert.equal(custoDeCompra(2), 2)
    assert.equal(custoDeCompra("0"), null)
    assert.equal(custoDeCompra("-1"), null)
    assert.equal(custoDeCompra(""), null)
    assert.equal(custoDeCompra(null), null)
    assert.equal(custoDeCompra("abc"), null)
    assert.equal(custoDeCompra(undefined), null)
  })
  it("data da ordem prefere a emissão e tolera ISO com hora", () => {
    assert.equal(dataDaOrdem({ emissao: "2026-12-01", comprada: "2026-12-05" }), "2026-12-01")
    assert.equal(dataDaOrdem({ emissao: "2026-12-20T10:00:00.000Z", comprada: null }), "2026-12-20")
    assert.equal(dataDaOrdem({ emissao: null, comprada: "2026-10-01" }), "2026-10-01")
    assert.equal(dataDaOrdem({ emissao: "vazio", comprada: null }), null)
  })
  it("último custo unitário real vem da OC histórica mais recente, com data e unidade de compra", () => {
    assert.deepEqual(ultimoCustoReal(dados.ordens, "p1", "s1"), {
      valor: 10.5,
      data: "2026-12-01",
      unidade: "KG",
      ordemId: "o1",
      numero: "4812",
      produto: "p1",
      fornecedor: "s1",
    })
    // p2/s3: OC parcial com unidade de compra diferente da unidade de estoque.
    assert.deepEqual(ultimoCustoReal(dados.ordens, "p2", "s3"), {
      valor: 2.5,
      data: "2026-11-20",
      unidade: "BARRA",
      ordemId: "o3",
      numero: "4790",
      produto: "p2",
      fornecedor: "s3",
    })
    // s2/p2 só tem OC cancelada e OC confirmada sem preço: não inventa custo.
    assert.equal(ultimoCustoReal(dados.ordens, "p2", "s2"), null)
    // s1/p3 tem histórico (OC recebida), mesmo sem oferta ativa.
    assert.equal(ultimoCustoReal(dados.ordens, "p3", "s1")?.valor, 7)
    // p1/s2 tem custo por BARRA em outra filial.
    assert.deepEqual(ultimoCustoReal(dados.ordens, "p1", "s2"), {
      valor: 8.2,
      data: "2026-12-11",
      unidade: "BARRA",
      ordemId: "o8",
      numero: "4903",
      produto: "p1",
      fornecedor: "s2",
    })
  })
  it("prazo médio é do produto na filial, nunca do fornecedor", () => {
    assert.equal(prazoMedioProdutoFilial(dados.estoque, "f1", "p1"), 7)
    assert.equal(prazoMedioProdutoFilial(dados.estoque, "f1", "p2"), null)
    assert.equal(prazoMedioProdutoFilial(dados.estoque, "f2", "p1"), null)
  })
  it("agrupa OCs vinculadas pela proposta", () => {
    const ordens = [
      { ...dados.ordens[0], propostaId: "prop-1" },
      { ...dados.ordens[1], propostaId: "prop-2" },
      { ...dados.ordens[2], propostaId: "prop-1" },
    ]
    assert.deepEqual(
      ordensDaProposta(ordens, "prop-1").map((o) => o.id),
      ["o1", "o3"]
    )
    assert.deepEqual(ordensDaProposta(ordens, "prop-x"), [])
  })
})

describe("cobertura, destaque e ranking por fornecedor", () => {
  const dados = painel()
  it("cobertura conta itens com oferta ativa ou histórico de OC, sem esconder ninguém", () => {
    const s1 = resumirFornecedor(dados, "s1", ["p1", "p2", "p3"])
    assert.ok(s1)
    assert.equal(s1.total, 3)
    assert.equal(s1.cobertura, 2)
    assert.equal(s1.porOferta, 1)
    assert.equal(s1.porHistorico, 1)
    assert.deepEqual(s1.itensComOferta, ["p1"])
    assert.deepEqual(s1.itensComHistorico, ["p1", "p3"])
    assert.deepEqual(s1.itensDescobertos, ["p2"])
    assert.equal(s1.historico, true)
    assert.equal(s1.prazoOferta, 5)
    assert.equal(s1.ultimoCusto?.valor, 7)
    assert.equal(s1.ultimoCusto?.unidade, "UN")

    const s2 = resumirFornecedor(dados, "s2", ["p1", "p2", "p3"])
    assert.ok(s2)
    // p3 tem vínculo explicitamente desativado: não conta como cobertura.
    assert.equal(s2.cobertura, 2)
    assert.equal(s2.porOferta, 2)
    assert.equal(s2.porHistorico, 0)
    assert.deepEqual(s2.itensDescobertos, ["p3"])
    assert.equal(s2.prazoOferta, 7)
    assert.equal(s2.ultimoCusto?.valor, 8.2)
    assert.equal(s2.ultimoCusto?.unidade, "BARRA")
  })
  it("sem oferta e sem histórico aparece com cobertura zero", () => {
    const s3 = resumirFornecedor(dados, "s3", ["p1", "p2"])
    assert.ok(s3)
    assert.equal(s3.total, 2)
    assert.equal(s3.cobertura, 1)
    assert.equal(s3.porOferta, 1)
    assert.equal(s3.porHistorico, 0)
    assert.deepEqual(s3.itensComOferta, ["p2"])
    assert.deepEqual(s3.itensComHistorico, ["p2"])
    assert.deepEqual(s3.itensDescobertos, ["p1"])
    // Oferta de p2 sem prazo: não inventa prazo.
    assert.equal(s3.prazoOferta, null)
    assert.equal(s3.ofertasComPrazo, 0)
    assert.equal(s3.ofertasTotal, 1)
    assert.equal(s3.ultimoCusto?.valor, 2.5)
    assert.equal(s3.ultimoCusto?.unidade, "BARRA")

    const zero = resumirFornecedor(dados, "s2", ["p3"])
    assert.ok(zero)
    assert.equal(zero.total, 1)
    assert.equal(zero.cobertura, 0)
    assert.equal(zero.historico, false)
    assert.equal(zero.prazoOferta, null)
    assert.equal(zero.ultimoCusto, null)
  })
  it("inativo, inexistente ou lista vazia ficam fora do ranking", () => {
    assert.equal(resumirFornecedor(dados, "s4", ["p1"]), null)
    assert.equal(resumirFornecedor(dados, "s9", ["p1"]), null)
    const vazio = rankingFornecedores(dados, [])
    assert.deepEqual(
      vazio.map((r) => r.id),
      ["s1", "s2", "s3"]
    )
    for (const r of vazio) {
      assert.equal(r.total, 0)
      assert.equal(r.cobertura, 0)
      assert.equal(r.historico, false)
      assert.equal(r.prazoOferta, null)
      assert.equal(r.ultimoCusto, null)
    }
  })
  it("ranking ordena por cobertura, depois histórico, depois nome", () => {
    const ranking = rankingFornecedores(dados, ["p1", "p2", "p3"])
    assert.deepEqual(
      ranking.map((r) => [r.id, r.cobertura, r.historico]),
      [
        ["s1", 2, true],
        ["s2", 2, true],
        ["s3", 1, true],
      ]
    )
    const desempate = {
      ...dados,
      fornecedores: [
        { id: "a", nome: "Alfa" },
        { id: "b", nome: "Beta" },
      ],
      fornecedoresBloqueados: [],
      ofertas: [{ produto: "p1", fornecedor: "a", prazoDias: 2 }],
      ordens: [
        {
          id: "x",
          numero: "1",
          produto: "p1",
          filial: "f1",
          fornecedor: "b",
          unidadeCompra: "UN",
          situacao: "recebida",
          situacaoOrdem: "recebida",
          emissao: "2026-12-01",
          precoCompra: null,
        },
      ],
    }
    // Mesma cobertura (1 de 1): quem tem histórico vem antes.
    assert.deepEqual(
      rankingFornecedores(desempate, ["p1"]).map((r) => r.id),
      ["b", "a"]
    )
  })
  it("rótulo do fornecedor mostra cobertura X de N e histórico sem esconder os demais", () => {
    const s1 = resumirFornecedor(dados, "s1", ["p1", "p2", "p3"])
    assert.ok(s1)
    assert.match(rotuloFornecedor(s1), /Aços Sul/)
    assert.match(rotuloFornecedor(s1), /cobre 2 de 3/)
    assert.match(rotuloFornecedor(s1), /histórico/i)
    const zero = resumirFornecedor(dados, "s2", ["p3"])
    assert.ok(zero)
    assert.match(rotuloFornecedor(zero), /Ferro Norte/)
    assert.match(rotuloFornecedor(zero), /cobre 0 de 1/)
  })
})
