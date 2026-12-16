// Testes de tela do pacote propostasUI: renderiza os componentes no servidor
// (sem navegador) com dublês e cobre regras puras de reabertura e avisos.
// Executar na raiz do frontend: node --test app/dashboard/compras/propostas-tela.test.ts
import assert from "node:assert/strict"
import { register } from "node:module"
import { test } from "node:test"

register("./propostas-teste-tsx.mjs", import.meta.url)

const { createElement } = await import("react")
const { renderToStaticMarkup } = await import("react-dom/server")
const tela = await import("./propostas.tsx")
const { alterarFornecedorPadrao } = await import("./propostas-calculo.ts")

type Painel = Parameters<typeof tela.EditorProposta>[0]["dados"]

function painel(extra: Record<string, unknown> = {}) {
  const base = {
    demo: true,
    editavel: true,
    podePlanejar: true,
    podeAprovar: true,
    hoje: "2026-12-14",
    versao: "v1",
    filiais: [
      { id: "f1", nome: "Matriz" },
      { id: "f2", nome: "Bagé" },
    ],
    fornecedores: [
      { id: "s1", nome: "Aços Sul" },
      { id: "s2", nome: "Ferro Norte", ativo: true },
      { id: "s3", nome: "Metais Leste", ativo: null },
      { id: "s4", nome: "Inativo SA", ativo: false },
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
        descricao: "Chapa galv.",
        unidade: "UN",
        referencia: null,
        barras: null,
        grupo: null,
      },
      {
        id: "p4",
        codigo: "400",
        descricao: "Produto novo",
        unidade: "KG",
        referencia: null,
        barras: null,
        grupo: null,
      },
    ],
    estoque: [
      posicao("p1", "f1", {}, { prazoMedio: 7 }),
      posicao("p2", "f1", { saldo: "4", sugestao: 16 }, { prazoMedio: null }),
      posicao("p3", "f1", { saldo: "1", sugestao: 5 }, { prazoMedio: null }),
      posicao("p4", "f1", { saldo: "0", sugestao: 3 }, { prazoMedio: null }),
    ],
    ofertas: [
      { produto: "p1", fornecedor: "s1", prazoDias: 5 },
      { produto: "p1", fornecedor: "s2", prazoDias: 3 },
      { produto: "p2", fornecedor: "s2", prazoDias: 7 },
      { produto: "p2", fornecedor: "s3", prazoDias: null },
    ],
    fornecedoresBloqueados: [{ produto: "p3", fornecedor: "s2" }],
    fonteOfertas: "relacao",
    precos: [
      {
        produto: "p1",
        filial: "f1",
        condicao: "À vista",
        valor: 12.5,
        principal: true,
      },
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
        pedida: "10",
        recebida: "10",
        pendente: "0",
        convertido: "0",
        situacao: "confirmada",
        situacaoOrdem: "recebida",
        estado: "encerrado",
        entregas: [],
        precoCompra: "10.5",
      },
      {
        id: "o2",
        ordem: "oc2",
        numero: "4790",
        produto: "p2",
        filial: "f1",
        fornecedor: "s3",
        comprada: "2026-11-25",
        emissao: "2026-11-20",
        unidadeCompra: "BARRA",
        pedida: "2",
        recebida: "1",
        pendente: "1",
        convertido: "1",
        situacao: "parcial",
        situacaoOrdem: "parcial",
        estado: "aberto",
        entregas: [],
        precoCompra: "2.5",
      },
      {
        id: "o3",
        ordem: "oc3",
        numero: "4800",
        produto: "p4",
        filial: "f1",
        fornecedor: "s1",
        comprada: "2026-12-10",
        emissao: "2026-12-10",
        unidadeCompra: "UN",
        pedida: "1",
        recebida: "1",
        pendente: "0",
        convertido: "0",
        situacao: "recebida",
        situacaoOrdem: "recebida",
        estado: "encerrado",
        entregas: [],
        precoCompra: "7",
      },
    ],
  }
  return { ...base, ...extra } as unknown as Painel
}

function posicao(
  produto: string,
  filial: string,
  extra: Record<string, unknown> = {},
  dadosAnalise: Record<string, unknown> = {}
) {
  const prazoMedio =
    typeof dadosAnalise.prazoMedio === "number" ? dadosAnalise.prazoMedio : null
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
    fisico: "10",
    analise: {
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
      prazoMedio,
      pedirAte: null,
      historico: [],
      projecao: [],
    },
    ...extra,
  }
}

type Proposta = Parameters<typeof tela.DetalheProposta>[0]["proposta"]

function item(produto: string, extra: Record<string, unknown> = {}) {
  const base: Record<string, Record<string, unknown>> = {
    p1: {
      produto: "p1",
      codigo: "100",
      descricao: "Ferro chato",
      unidade: "KG",
      quantidade: 10,
      saldo: 10,
      minimo: 5,
      maximo: 50,
      aCaminho: 0,
      sugestao: 40,
      mediaDia: 2,
      dias: 5,
      excesso: 0,
      preco: 12.5,
    },
    p2: {
      produto: "p2",
      codigo: "200",
      descricao: "Parafuso",
      unidade: "UN",
      quantidade: 4,
      saldo: 4,
      minimo: 10,
      maximo: 20,
      aCaminho: 0,
      sugestao: 16,
      mediaDia: 1,
      dias: 4.5,
      excesso: 0,
      preco: null,
    },
    p3: {
      produto: "p3",
      codigo: "300",
      descricao: "Chapa galv.",
      unidade: "UN",
      quantidade: 2,
      saldo: 1,
      minimo: 10,
      maximo: null,
      aCaminho: null,
      sugestao: 5,
      mediaDia: null,
      dias: null,
      excesso: null,
      preco: null,
    },
  }
  return { ...base[produto], ...extra }
}

function propostaDividida(extra: Record<string, unknown> = {}) {
  const base = {
    id: "prop-1abcdef",
    revisao: 2,
    status: "aprovada",
    filial: "f1",
    fornecedor: null,
    fornecedorNome: null,
    previsao: "2026-12-20",
    parcial: false,
    justificativa: "",
    motivo: null,
    criadaEm: "2026-12-14T10:00:00.000Z",
    atualizadaEm: "2026-12-14T11:00:00.000Z",
    enviadaEm: "2026-12-14T10:30:00.000Z",
    filialNome: "Matriz",
    itens: [
      item("p1", {
        fornecedor: "s1",
        fornecedorNome: "Aços Sul",
        precoCompra: 8.5,
        fornecedorConfirmado: true,
      }),
      item("p2", {
        fornecedor: "s2",
        fornecedorNome: "Ferro Norte",
        precoCompra: 2.5,
        fornecedorConfirmado: true,
      }),
      item("p3", {
        fornecedor: "s3",
        fornecedorNome: "Metais Leste",
        precoCompra: null,
        fornecedorConfirmado: false,
      }),
    ],
  }
  return { ...base, ...extra } as unknown as Proposta
}

function propostaLegada(extra: Record<string, unknown> = {}) {
  const base = {
    id: "prop-2abcdef",
    revisao: 1,
    status: "pendente",
    filial: "f1",
    fornecedor: "s1",
    fornecedorNome: "Aços Sul",
    previsao: "2026-12-22",
    parcial: false,
    justificativa: "",
    motivo: null,
    criadaEm: "2026-12-14T09:00:00.000Z",
    atualizadaEm: "2026-12-14T09:30:00.000Z",
    enviadaEm: "2026-12-14T09:30:00.000Z",
    filialNome: "Matriz",
    itens: [item("p1", { quantidade: 12 })],
  }
  return { ...base, ...extra } as unknown as Proposta
}

function render(elemento: unknown) {
  // Normaliza o espaço inseparável do Intl (R$ 10,00) para facilitar as buscas.
  return renderToStaticMarkup(elemento as never).replace(/&nbsp;|\u00a0/g, " ")
}

const editorComum = {
  base: null,
  aviso: "",
  salvar: async () => {
    throw new Error("não deveria salvar no teste de render")
  },
  concluir: () => {},
  cancelar: () => {},
  descartar: () => {},
  informarSujo: () => {},
}

test("editor mostra todos os fornecedores ativos, inclusive sem oferta, mesmo antes de adicionar produto", () => {
  const saida = render(
    createElement(tela.EditorProposta, {
      ...editorComum,
      dados: painel(),
      inicial: {
        filial: "f1",
        fornecedor: null,
        previsao: null,
        parcial: false,
        justificativa: "",
        itens: [],
      },
    })
  )
  for (const id of ["s1", "s2", "s3"])
    assert.match(saida, new RegExp(`data-fornecedor="${id}"`), id)
  assert.doesNotMatch(saida, /data-fornecedor="s4"/)
  assert.ok(saida.includes("Aços Sul") && saida.includes("Ferro Norte"))
  assert.ok(saida.includes("Metais Leste"))
  // Sem itens: cobertura não inventa número; fornecedor continua selecionável.
  assert.ok(saida.includes("sem itens na proposta"))
  assert.match(saida, /aria-label="Fornecedor padrão"/)
  assert.doesNotMatch(saida, /aria-label="Fornecedor padrão"[^>]*disabled/)
})

test("editor com padrão, substituição, preço editável e item sem oferta mostra avisos e indicadores", () => {
  const saida = render(
    createElement(tela.EditorProposta, {
      ...editorComum,
      abrirOrdem: () => {},
      dados: painel(),
      inicial: {
        filial: "f1",
        fornecedor: "s1",
        previsao: null,
        parcial: false,
        justificativa: "",
        itens: [
          { produto: "p1", texto: "10" },
          { produto: "p2", texto: "4", fornecedor: "s3", preco: "2,50" },
          { produto: "p4", texto: "1", fornecedor: "s1" },
        ],
      },
    })
  )
  // Todos os ativos aparecem, com cobertura X de N e destaque de histórico.
  for (const id of ["s1", "s2", "s3"])
    assert.match(saida, new RegExp(`data-fornecedor="${id}"`), id)
  assert.ok(saida.includes("cobre 2 de 3"))
  assert.ok(saida.includes("cobre 1 de 3"))
  assert.ok(saida.includes("Histórico de compras"))
  assert.ok(saida.includes("Cobertura: 2 de 3 itens"))
  // Último custo real com data e unidade de compra (inclusive unidade diferente).
  assert.ok(saida.includes("Último custo real: R$ 10,50 / KG"))
  assert.ok(saida.includes("01/12/2026"))
  assert.ok(saida.includes("Último custo real: R$ 2,50 / BARRA"))
  assert.ok(saida.includes("20/11/2026"))
  // Prazo de oferta e média do produto na filial são coisas distintas e rotuladas.
  assert.ok(saida.includes("Prazo de oferta: até 5 dias"))
  assert.ok(saida.includes("Prazo de oferta: até 7 dias"))
  assert.ok(saida.includes("Prazo de oferta não informado"))
  assert.ok(saida.includes("Média do produto na filial: 7 dias"))
  assert.ok(saida.includes("Sem média do produto na filial"))
  // Falta de oferta (mesmo com histórico) é avisada no editor e na linha.
  assert.ok(saida.includes("Fornecedor a confirmar"))
  assert.ok(saida.includes("Cód. 400"))
  assert.ok(saida.includes("Sem oferta conhecida"))
  // Preço negociado editável, separado do preço de venda.
  assert.ok(saida.includes('value="2,50"'))
  assert.ok(saida.includes('placeholder="Informe"'))
  assert.ok(!saida.includes('placeholder="Sem preço"'))
  assert.ok(saida.includes('aria-label="Usar último custo real de Ferro chato"'))
  assert.ok(!saida.includes('Usar último custo real de Parafuso'))
  assert.ok(saida.includes('aria-label="Abrir OC 4790"'))
  assert.match(saida, />OC 4790<\/button>(?:<!-- -->)? em aberto/)
  assert.ok(saida.includes("Preço de compra"))
  assert.ok(saida.includes("Custo negociado (compra)"))
  assert.ok(saida.includes("Excesso a preço de venda"))
  assert.ok(saida.includes("R$ 10,00 parcial"))
  assert.ok(saida.includes("2 itens sem preço"))
  // Unidade de compra diferente (BARRA vs UN): "usar" não aparece mesmo com preço vazio.
  const unidadeDiferente = render(
    createElement(tela.EditorProposta, {
      ...editorComum,
      dados: painel(),
      inicial: {
        filial: "f1",
        fornecedor: "s3",
        previsao: null,
        parcial: false,
        justificativa: "",
        itens: [{ produto: "p2", texto: "4", fornecedor: "s3" }],
      },
    })
  )
  assert.ok(unidadeDiferente.includes("Último custo real: R$ 2,50 / BARRA"))
  assert.ok(!unidadeDiferente.includes("Usar último custo real de Parafuso"))
  // Resumo agrupado por fornecedor para a divisão.
  assert.ok(saida.includes("Divisão por fornecedor"))
  assert.ok(saida.includes("Aços Sul"))
  assert.ok(saida.includes("Metais Leste"))
  assert.ok(saida.includes("2 itens"))
  assert.ok(saida.includes("1 itens") || saida.includes("1 item"))
  // Botão para dividir linhas entre fornecedores.
  assert.match(saida, /Dividir entre fornecedores/)
})

test("editor alerta fornecedor padrão inativo e vínculo explicitamente desativado", () => {
  const inativo = render(
    createElement(tela.EditorProposta, {
      ...editorComum,
      dados: painel(),
      inicial: {
        filial: "f1",
        fornecedor: "s4",
        previsao: null,
        parcial: false,
        justificativa: "",
        itens: [{ produto: "p1", texto: "10" }],
      },
    })
  )
  assert.ok(inativo.includes("Inativo SA"))
  assert.match(inativo, /está inativo/i)
  assert.doesNotMatch(inativo, /data-fornecedor="s4"/)

  const bloqueado = render(
    createElement(tela.EditorProposta, {
      ...editorComum,
      dados: painel(),
      inicial: {
        filial: "f1",
        fornecedor: "s2",
        previsao: null,
        parcial: false,
        justificativa: "",
        itens: [{ produto: "p3", texto: "1" }],
      },
    })
  )
  assert.match(bloqueado, /vínculo com Ferro Norte está desativado/i)
})

const semAtualizar = null

function detalhe(
  dados: Painel,
  proposta: Proposta,
  extra: Record<string, unknown> = {}
) {
  return render(
    createElement(tela.DetalheProposta, {
      dados,
      proposta,
      atualizar: semAtualizar,
      voltar: () => {},
      abrirRascunho: () => {},
      decidir: async () => {},
      ...extra,
    })
  )
}

test("detalhe de aprovada mostra resumo agrupado, custo separado da venda, aviso e botão explícito de conversão", () => {
  const saida = detalhe(painel(), propostaDividida(), {
    onConverter: () => {},
  })
  assert.ok(saida.includes("Divisão por fornecedor"))
  for (const nome of ["Aços Sul", "Ferro Norte", "Metais Leste"])
    assert.ok(saida.includes(nome), nome)
  assert.ok(saida.includes("Custo negociado (compra)"))
  assert.ok(saida.includes("R$ 95,00 parcial"))
  assert.ok(saida.includes("1 item sem preço"))
  assert.ok(saida.includes("Excesso a preço de venda"))
  assert.ok(saida.includes("Fornecedor a confirmar"))
  assert.ok(saida.includes("Cód. 300"))
  assert.ok(saida.includes("Metais Leste"))
  assert.match(saida, /data-acao="converter"/)
  assert.ok(saida.includes("uma por fornecedor"))
  assert.ok(saida.includes("Nenhuma ordem de compra é emitida no ERP"))
  assert.ok(saida.includes("R$ 8,50 / KG"))
  assert.ok(saida.includes("Sem preço negociado"))
})

test("detalhe de legado herda o cabeçalho, avisa e não inventa custo", () => {
  const p = propostaLegada()
  const saida = detalhe(painel(), p, { onConverter: () => {} })
  assert.ok(saida.includes("Aços Sul"))
  assert.ok(saida.includes("Fornecedor a confirmar"))
  assert.ok(saida.includes("Cód. 100"))
  assert.ok(saida.includes("Sem preço negociado"))
  assert.ok(saida.includes("Sem custo negociado informado"))
  assert.ok(!saida.includes("data-acao=\"converter\""))
  assert.match(saida, /Somente propostas aprovadas/i)
})

test("detalhe de aprovada sem callback não converte e explica que é só na demonstração editável", () => {
  const saida = detalhe(painel(), propostaDividida())
  assert.ok(!saida.includes('data-acao="converter"'))
  assert.match(saida, /demonstração editável/i)
})

test("detalhe mostra OCs vinculadas por propostaId e impede nova conversão", () => {
  const dados = painel({
    ordens: [
      ...(painel().ordens as unknown as Record<string, unknown>[]),
      {
        id: "o9",
        ordem: "oc9",
        numero: "5000",
        produto: "p1",
        filial: "f1",
        fornecedor: "s1",
        comprada: "2026-12-14",
        emissao: "2026-12-14",
        unidadeCompra: "KG",
        pedida: "10",
        recebida: "0",
        pendente: "10",
        convertido: "10",
        situacao: "confirmada",
        situacaoOrdem: "confirmada",
        estado: "aberto",
        entregas: [],
        precoCompra: "8.5",
        propostaId: "prop-1abcdef",
      },
    ],
  })
  const saida = detalhe(dados, propostaDividida(), { onConverter: () => {} })
  assert.ok(saida.includes("OC 5000"))
  assert.match(saida, /já foi convertida/i)
  assert.ok(!saida.includes('data-acao="converter"'))
})

test("detalhe aprovada com item sem fornecedor não oferece conversão", () => {
  const semDono = propostaDividida({
    itens: [
      item("p1", {
        fornecedor: "s1",
        fornecedorNome: "Aços Sul",
        precoCompra: 8.5,
        fornecedorConfirmado: true,
      }),
      item("p2", {
        fornecedor: null,
        fornecedorNome: null,
        precoCompra: null,
        fornecedorConfirmado: null,
      }),
    ],
  })
  const saida = detalhe(painel(), semDono, { onConverter: () => {} })
  assert.ok(!saida.includes('data-acao="converter"'))
  assert.match(saida, /sem fornecedor/i)
})

test("detalhe pendente não mostra botão de conversão", () => {
  const saida = detalhe(painel(), propostaLegada({ status: "pendente" }), {
    onConverter: () => {},
  })
  assert.ok(!saida.includes('data-acao="converter"'))
})

test("lista mostra fornecedores efetivos da proposta dividida e marca a confirmar", () => {
  const dados = painel()
  const saida = render(
    createElement(tela.ListaPropostas, {
      dados,
      filial: "f1",
      propostas: [propostaDividida(), propostaLegada()],
      erro: "",
      carregando: false,
      atualizar: null,
      tentar: () => {},
      abrir: () => {},
      voltar: () => {},
    })
  )
  assert.ok(saida.includes("Dividida entre 3 fornecedores"))
  assert.ok(saida.includes("Aços Sul"))
  assert.ok(saida.includes("a confirmar"))
})

test("itensAConfirmar e fornecedoresDaProposta entendem divisão, legado e cabeçalho nulo", () => {
  const dividida = propostaDividida()
  assert.deepEqual(
    tela.itensAConfirmar(dividida).map((i: { produto: string }) => i.produto),
    ["p3"]
  )
  assert.deepEqual(
    tela
      .fornecedoresDaProposta(dividida)
      .map((f: { nome: string }) => f.nome),
    ["Aços Sul", "Ferro Norte", "Metais Leste"]
  )
  const legado = propostaLegada()
  assert.deepEqual(
    tela.itensAConfirmar(legado).map((i: { produto: string }) => i.produto),
    ["p1"]
  )
  assert.deepEqual(
    tela.fornecedoresDaProposta(legado).map((f: { nome: string }) => f.nome),
    ["Aços Sul"]
  )
  const semDono = propostaLegada({ fornecedor: null, fornecedorNome: null })
  assert.deepEqual(tela.itensAConfirmar(semDono), [])
  assert.deepEqual(tela.fornecedoresDaProposta(semDono), [])
})

test("reabertura preserva substituições e preço, normalizando herança do cabeçalho", () => {
  // Dividida: cabeçalho nulo, cada linha com seu fornecedor e preço.
  const rDividida = tela.rascunhoDaProposta(propostaDividida())
  assert.deepEqual(rDividida, {
    filial: "f1",
    fornecedor: null,
    previsao: "2026-12-20",
    parcial: false,
    justificativa: "",
    itens: [
      { produto: "p1", texto: "10", fornecedor: "s1", preco: "8,5" },
      { produto: "p2", texto: "4", fornecedor: "s2", preco: "2,5" },
      { produto: "p3", texto: "2", fornecedor: "s3", preco: "" },
    ],
  })
  // Cabeçalho s1 com linha efetiva s1: volta a herdar; substituição s2 é preservada.
  const mista = propostaLegada({
    status: "rascunho",
    itens: [
      item("p1", {
        fornecedor: "s1",
        fornecedorNome: "Aços Sul",
        precoCompra: 9,
        fornecedorConfirmado: true,
      }),
      item("p2", {
        fornecedor: "s2",
        fornecedorNome: "Ferro Norte",
        precoCompra: null,
        fornecedorConfirmado: true,
      }),
    ],
  })
  const rMista = tela.rascunhoDaProposta(mista)
  assert.equal(rMista.fornecedor, "s1")
  assert.equal(rMista.itens[0].fornecedor, null)
  assert.equal(rMista.itens[0].preco, "9")
  assert.equal(rMista.itens[1].fornecedor, "s2")
  assert.equal(rMista.itens[1].preco, "")
})

test("F1: reabertura usa fornecedorExplicito do servidor; legado sem flag infere só quando difere do cabeçalho", () => {
  // Novo snapshot: flag true preserva escolha explícita mesmo igual ao padrão.
  const novoIgual = propostaLegada({
    status: "rascunho",
    fornecedor: "s1",
    fornecedorNome: "Aços Sul",
    itens: [
      item("p1", {
        fornecedor: "s1",
        fornecedorNome: "Aços Sul",
        fornecedorExplicito: true,
        precoCompra: 9,
        fornecedorConfirmado: true,
      }),
      item("p2", {
        fornecedor: "s1",
        fornecedorNome: "Aços Sul",
        fornecedorExplicito: false,
        precoCompra: null,
        fornecedorConfirmado: true,
      }),
      item("p3", {
        fornecedor: "s2",
        fornecedorNome: "Ferro Norte",
        fornecedorExplicito: true,
        precoCompra: 2.5,
        fornecedorConfirmado: true,
      }),
    ],
  })
  const rNovo = tela.rascunhoDaProposta(novoIgual)
  assert.equal(rNovo.itens[0].fornecedor, "s1", "flag true igual ao padrão continua explícito")
  assert.equal(rNovo.itens[1].fornecedor, null, "flag false herda o padrão")
  assert.equal(rNovo.itens[2].fornecedor, "s2")
  // Trocar o padrão após reabrir muda só a linha herdada (flag false).
  const trocado = alterarFornecedorPadrao(rNovo, "s3")
  assert.equal(trocado.itens[0].fornecedor, "s1")
  assert.equal(trocado.itens[1].fornecedor, null)
  assert.equal(trocado.itens[1].fornecedor, null)
  assert.equal(trocado.fornecedor, "s3")
  assert.equal(trocado.itens[2].fornecedor, "s2")
  assert.equal(trocado.itens[0].preco, "9")
  assert.equal(trocado.itens[2].preco, "2,5")

  // Legado sem flag: fornecedor não nulo diferente do cabeçalho é explícito;
  // igual ao cabeçalho herda; nulo/ausente herda.
  const legado = propostaLegada({
    status: "rascunho",
    fornecedor: "s1",
    itens: [
      item("p1", { fornecedor: "s1" }),
      item("p2", { fornecedor: "s2" }),
      item("p3", { fornecedor: null }),
    ],
  })
  const rLegado = tela.rascunhoDaProposta(legado)
  assert.equal(rLegado.itens[0].fornecedor, null)
  assert.equal(rLegado.itens[1].fornecedor, "s2")
  assert.equal(rLegado.itens[2].fornecedor, null)

  // Legado dividido (cabeçalho nulo): ids por linha continuam explícitos.
  const rDividida = tela.rascunhoDaProposta(propostaDividida())
  assert.deepEqual(
    rDividida.itens.map((i: { fornecedor?: string | null }) => i.fornecedor),
    ["s1", "s2", "s3"]
  )
})

test("F1: editor diferencia herdar o padrão de escolher explicitamente o mesmo fornecedor", () => {
  // Linha 1 herda s1; linha 2 escolheu s1 explicitamente; linha 3 escolheu s2.
  const saida = render(
    createElement(tela.EditorProposta, {
      ...editorComum,
      dados: painel(),
      inicial: {
        filial: "f1",
        fornecedor: "s1",
        previsao: null,
        parcial: false,
        justificativa: "",
        itens: [
          { produto: "p1", texto: "10" },
          { produto: "p2", texto: "4", fornecedor: "s1" },
          { produto: "p3", texto: "1", fornecedor: "s2" },
        ],
      },
    })
  )
  const selectP1 = saida.match(
    /<select[^>]*aria-label="Fornecedor de Ferro chato"[^>]*>[\s\S]*?<\/select>/
  )?.[0] ?? ""
  const selectP2 = saida.match(
    /<select[^>]*aria-label="Fornecedor de Parafuso"[^>]*>[\s\S]*?<\/select>/
  )?.[0] ?? ""
  assert.ok(selectP1 && selectP2)
  assert.match(selectP1, /<option[^>]*value=""[^>]*selected="">Usar padrão: Aços Sul/)
  assert.match(selectP2, /<option[^>]*value="s1"[^>]*selected="">Aços Sul/)
  assert.doesNotMatch(selectP2, /value=""[^>]*selected=""/)
  assert.ok(saida.includes("Escolha explícita igual ao padrão"))
  assert.ok(saida.includes("Escolha explícita desta linha"))
})
