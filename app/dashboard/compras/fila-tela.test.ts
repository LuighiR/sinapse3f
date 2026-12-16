// Executar na raiz do frontend: node --test app/dashboard/compras/fila-tela.test.ts
// Renderiza os componentes da fila no servidor (sem navegador) com dublês do envelope.
import assert from "node:assert/strict"
import { register } from "node:module"
import { test } from "node:test"

register("./teste-tsx.mjs", import.meta.url)

const { createElement } = await import("react")
const { renderToStaticMarkup } = await import("react-dom/server")
const tela = await import("./fila-tela.tsx")
const fila = await import("./fila.ts")

const contagens: Record<string, number> = {
  acao: 37,
  todos: 912,
  zerado: 4,
  atraso: 6,
  risco: 3,
  falta: 11,
  semana: 9,
  coberto: 15,
  sem_compra: 12,
  comprado: 40,
  pendencia: 2,
  urgentes: 5,
  mes: 21,
  chegaTarde: 3,
  semPrevisao: 7,
  novas: 1,
  acelerados: 8,
}

function html(elemento: unknown) {
  return renderToStaticMarkup(elemento as never)
}

test("cartões mostram totais do servidor e o filtro ativo", () => {
  const saida = html(
    createElement(tela.Indicadores, {
      contagens,
      filtro: "atraso",
      filtrar: () => {},
    })
  )
  for (const c of fila.CARTOES) {
    assert.ok(saida.includes(c.titulo), c.titulo)
    assert.ok(
      saida.includes(">" + contagens[c.chave].toLocaleString("pt-BR") + "<"),
      c.chave
    )
  }
  assert.match(saida, /aria-pressed="true"[^>]*data-chave="atraso"/)
  assert.equal((saida.match(/aria-pressed="true"/g) ?? []).length, 1)
  assert.match(saida, /Fora da fila/i)
})

test("contagem ausente aparece como traço, nunca como zero", () => {
  const saida = html(
    createElement(tela.Indicadores, {
      contagens: { acao: 1 },
      filtro: "acao",
      filtrar: () => {},
    })
  )
  assert.ok(!/>0</.test(saida))
  assert.ok(saida.includes(">—<"))
})

test("filtros rápidos com contagem e alertas antigos 4+6 visíveis", () => {
  const rapidos = html(
    createElement(tela.FiltrosRapidos, {
      contagens,
      filtro: "acao",
      filtrar: () => {},
    })
  )
  for (const r of fila.RAPIDOS) assert.ok(rapidos.includes(r.titulo), r.titulo)
  assert.ok(rapidos.includes(">37<") && rapidos.includes(">912<"))
  const alertas = html(
    createElement(tela.AlertasLegados, {
      contagens,
      filtro: "",
      filtrar: () => {},
    })
  )
  for (const a of fila.ALERTAS_LEGADOS) {
    assert.ok(alertas.includes(a.titulo), a.titulo)
    assert.ok(alertas.includes(">" + contagens[a.chave] + "<"), a.chave)
  }
})

test("paginação mostra intervalo e trava extremos", () => {
  const base = {
    painel: {} as never,
    tamanho: 50,
    total: 120,
    paginas: 3,
    contagens: {},
    grupos: [],
  }
  const primeira = html(
    createElement(tela.Paginacao, {
      resposta: { ...base, pagina: 1 },
      ir: () => {},
      ocupado: false,
    })
  )
  assert.ok(primeira.includes("1–50 de 120"))
  assert.match(primeira, /<button[^>]*disabled=""[^>]*aria-label="Página anterior"/)
  assert.ok(primeira.includes("Página 1 de 3"))
  const ultima = html(
    createElement(tela.Paginacao, {
      resposta: { ...base, pagina: 3 },
      ir: () => {},
      ocupado: false,
    })
  )
  assert.ok(ultima.includes("101–120 de 120"))
  assert.match(ultima, /<button[^>]*disabled=""[^>]*aria-label="Próxima página"/)
})

test("estado vazio diferencia sem pendências de busca sem resultado", () => {
  const semPendencia = html(
    createElement(tela.Vazio, { situacao: "sem-pendencias", limpar: () => {} })
  )
  assert.match(semPendencia, /Nenhum item exige ação/)
  const semResultado = html(
    createElement(tela.Vazio, { situacao: "sem-resultado", limpar: () => {} })
  )
  assert.match(semResultado, /Nenhum resultado para a busca/)
  assert.match(semResultado, /Limpar filtros/)
})

test("painel completo só para abas e edição, nunca na fila", () => {
  assert.equal(fila.precisaCompleto("Reposição", false), false)
  assert.equal(fila.precisaCompleto("Reposição", true), true)
  for (const aba of ["Produtos", "Ordens de compra", "Propostas", "Relatórios"])
    assert.equal(fila.precisaCompleto(aba, false), true, aba)
  assert.equal(fila.fonteDetalhe("Reposição"), "item")
  assert.equal(fila.fonteDetalhe("Relatórios"), "completo")
})

test("tabela da fila renderiza sem séries, com motivo e seleção de outra página", async () => {
  const { TabelaReposicao } = await import("./tabela-reposicao.tsx")
  const { painel } = await import("./comercial.fixture.ts")
  const dados = painel()
  const p = dados.estoque[0]
  const fila = {
    ...dados,
    estoque: [
      {
        ...p,
        atrasos: 1,
        analise: { ...p.analise, historico: [], projecao: [] },
      },
    ],
  }
  const saida = html(
    createElement(TabelaReposicao, {
      dados: fila,
      posicoes: fila.estoque,
      filial: "",
      agrupada: false,
      recolhidos: new Set<string>(),
      alternarGrupo: () => {},
      selecionaveis: true,
      selecionadas: [{ produto: "outra-pagina", filial: p.filial }],
      marcar: () => {},
      marcarVarias: () => {},
      expandida: "",
      expandir: () => {},
      abrir: () => {},
      abrirOrdem: () => {},
    })
  )
  assert.match(saida, /Entrega atrasada/)
  assert.match(saida, /aria-label="Selecionar /)
  assert.doesNotMatch(saida, /data-selecionada/)

  const ordenadaAsc = html(
    createElement(TabelaReposicao, {
      dados: fila,
      posicoes: fila.estoque,
      filial: "",
      agrupada: false,
      recolhidos: new Set<string>(),
      alternarGrupo: () => {},
      selecionaveis: true,
      selecionadas: [],
      marcar: () => {},
      marcarVarias: () => {},
      expandida: "",
      expandir: () => {},
      abrir: () => {},
      abrirOrdem: () => {},
      ordem: "saldo",
      direcao: "asc",
      ordenar: () => {},
    })
  )
  assert.equal((ordenadaAsc.match(/aria-sort="/g) ?? []).length, 9)
  assert.match(
    ordenadaAsc,
    /<th[^>]*aria-sort="ascending"[^>]*data-ordenada="true"[^>]*><button[^>]*title="Ordenação crescente\. Clique para alternar\."[^>]*><span>Saldo<\/span>/
  )
  assert.equal((ordenadaAsc.match(/aria-sort="none"/g) ?? []).length, 8)
  assert.match(ordenadaAsc, /<th[^>]*>Un\.<\/th>/)
  assert.match(ordenadaAsc, /<th[^>]*>Mín\. \/ máx\.<\/th>/)

  const ordenadaDesc = html(
    createElement(TabelaReposicao, {
      dados: fila,
      posicoes: fila.estoque,
      filial: "",
      agrupada: false,
      recolhidos: new Set<string>(),
      alternarGrupo: () => {},
      selecionaveis: false,
      selecionadas: [],
      marcar: () => {},
      marcarVarias: () => {},
      expandida: "",
      expandir: () => {},
      abrir: () => {},
      abrirOrdem: () => {},
      ordem: "vendas",
      direcao: "desc",
      ordenar: () => {},
    })
  )
  assert.match(
    ordenadaDesc,
    /<th[^>]*aria-sort="descending"[^>]*data-ordenada="true"[^>]*><button[^>]*title="Ordenação decrescente\. Clique para alternar\."[^>]*><span>Vendas 30d<\/span>/
  )
})

test("AvisoOrdemConteudo e textoOrdemEmAberto renderizam item único, várias OCs, situação a conferir e seleção em lote", async () => {
  const { AvisoOrdemConteudo, textoOrdemEmAberto } = await import("./aviso-ordem.tsx")
  const hoje = "2026-12-15"
  const nome = (id: string | null) => (id === "s1" ? "Metalúrgica Delta" : "")

  assert.equal(
    textoOrdemEmAberto(
      {
        ordem: "oc1",
        numero: "4813",
        fornecedor: "s1",
        pendentes: [{ quantidade: 80, unidade: "UN" }],
        data: "2026-12-19",
        aConferir: false,
      },
      nome,
      hoje
    ),
    "OC 4813 · Metalúrgica Delta · faltam 80 un · chega em 19/12/2026"
  )
  assert.match(
    textoOrdemEmAberto(
      {
        ordem: "oc2",
        numero: "4814",
        fornecedor: null,
        pendentes: [{ quantidade: 1, unidade: "KG" }],
        data: "2026-12-10",
        aConferir: true,
      },
      nome,
      hoje
    ),
    /OC 4814 · Fornecedor não informado · situação a conferir · falta 1 kg · atrasada desde 10\/12\/2026/
  )

  const itemUnico = html(
    createElement(AvisoOrdemConteudo, {
      alvo: {
        modo: "item",
        produto: "p1",
        descricao: "Vergalhão CA-50 8 mm",
        filialNome: "Matriz · Pelotas",
        ordens: [
          {
            ordem: "oc1",
            numero: "4813",
            fornecedor: "s1",
            pendentes: [{ quantidade: 80, unidade: "UN" }],
            data: hoje,
            aConferir: true,
          },
        ],
      },
      hoje,
      nomeFornecedor: nome,
      onCancelar: () => {},
      onContinuar: () => {},
      onAbrirOrdem: () => {},
    })
  )
  assert.ok(itemUnico.includes("Vergalhão CA-50 8 mm já tem ordem de compra em aberto"))
  assert.ok(itemUnico.includes("situação a conferir"))
  assert.ok(itemUnico.includes("chega hoje"))
  assert.ok(itemUnico.includes("Cancelar"))
  assert.ok(itemUnico.includes("Abrir OC 4813"))
  assert.ok(itemUnico.includes("Continuar mesmo assim"))

  const variasOcs = html(
    createElement(AvisoOrdemConteudo, {
      alvo: {
        modo: "item",
        produto: "p1",
        descricao: "Vergalhão CA-50 8 mm",
        filialNome: "Matriz · Pelotas",
        ordens: [
          {
            ordem: "oc1",
            numero: "4813",
            fornecedor: "s1",
            pendentes: [{ quantidade: 80, unidade: "UN" }],
            data: "2026-12-19",
            aConferir: false,
          },
          {
            ordem: "oc2",
            numero: "4814",
            fornecedor: "s1",
            pendentes: [{ quantidade: 20, unidade: "UN" }],
            data: null,
            aConferir: false,
          },
        ],
      },
      hoje,
      nomeFornecedor: nome,
      onCancelar: () => {},
      onContinuar: () => {},
      onAbrirOrdem: () => {},
    })
  )
  assert.ok(variasOcs.includes("Abrir OC 4813"))
  assert.ok(variasOcs.includes("Abrir OC 4814"))
  assert.ok(variasOcs.includes("sem previsão de chegada"))

  const lote = html(
    createElement(AvisoOrdemConteudo, {
      alvo: {
        modo: "lote",
        total: 3,
        filialNome: "Matriz · Pelotas",
        comOrdem: [
          {
            produto: "p1",
            codigo: "1001",
            descricao: "Ferro chato",
            ordens: [
              {
                ordem: "oc1",
                numero: "4813",
                fornecedor: "s1",
                pendentes: [{ quantidade: 80, unidade: "KG" }],
                data: "2026-12-19",
                aConferir: false,
              },
            ],
          },
        ],
        semOrdemTotal: 2,
      },
      hoje,
      nomeFornecedor: nome,
      onCancelar: () => {},
      onContinuar: () => {},
      onSemOrdem: () => {},
      onAbrirOrdem: () => {},
    })
  )
  assert.ok(lote.includes("1 de 3 itens já tem OC em aberto"))
  assert.ok(lote.includes("Cód. 1001"))
  assert.ok(lote.includes("Abrir OC 4813"))
  assert.ok(lote.includes("Marcar só os 2 sem OC"))
  assert.ok(lote.includes("Marcar todos"))

  const loteUmSemOc = html(
    createElement(AvisoOrdemConteudo, {
      alvo: {
        modo: "lote",
        total: 3,
        filialNome: "Matriz",
        comOrdem: [
          { produto: "p1", codigo: "1001", descricao: "Ferro", ordens: [] },
          { produto: "p2", codigo: "1002", descricao: "Tubo", ordens: [] },
        ],
        semOrdemTotal: 1,
      },
      hoje,
      nomeFornecedor: nome,
      onCancelar: () => {},
      onContinuar: () => {},
      onSemOrdem: () => {},
      onAbrirOrdem: () => {},
    })
  )
  assert.ok(loteUmSemOc.includes("2 de 3 itens já têm OC em aberto"))
  assert.ok(loteUmSemOc.includes("Marcar só 1 sem OC"))

  const loteZeroSemOc = html(
    createElement(AvisoOrdemConteudo, {
      alvo: {
        modo: "lote",
        total: 2,
        filialNome: "Matriz",
        comOrdem: [
          { produto: "p1", codigo: "1001", descricao: "Ferro", ordens: [] },
          { produto: "p2", codigo: "1002", descricao: "Tubo", ordens: [] },
        ],
        semOrdemTotal: 0,
      },
      hoje,
      nomeFornecedor: nome,
      onCancelar: () => {},
      onContinuar: () => {},
      onSemOrdem: () => {},
      onAbrirOrdem: () => {},
    })
  )
  assert.ok(!loteZeroSemOc.includes("sem OC"))
})

test("integração: monitor restaurado com fechamento e prévia de até 3 itens", () => {
  const filiais = [{ id: "1", nome: "Matriz" }, { id: "2", nome: "Bagé" }]
  const item = (produto: string, variacao: number | null = null) => ({
    produto, filial: "1", descricao: "Produto " + produto, unidade: "UN", saldo: "4", variacao,
  })
  const saida = html(
    createElement(tela.AlertaDoDia, {
      monitor: {
        fechamento: "2026-12-12",
        novas: { total: 4, semDados: false, itens: [item("1"), item("2"), item("3")] },
        acelerados: { total: 1, semDados: false, itens: [item("9", 87.4)] },
      },
      filiais,
      filtro: "acao",
      verTodos: () => {},
      abrir: () => {},
    })
  )
  assert.match(saida, /Fechamento de 12\/12\/2026/)
  assert.equal((saida.match(/<li/g) ?? []).length, 4)
  assert.match(saida, /Produto 1/)
  assert.match(saida, /Matriz/)
  assert.match(saida, /Agora 4 un/)
  assert.match(saida, /\+87%/)
  assert.match(saida, /Ver todos os 4/)
  assert.doesNotMatch(saida, /Ver todos os 1</)

  const semDados = html(
    createElement(tela.AlertaDoDia, {
      monitor: {
        fechamento: null,
        novas: { total: 0, semDados: true, itens: [] },
        acelerados: { total: 0, semDados: false, itens: [] },
      },
      filiais,
      filtro: "acao",
      verTodos: () => {},
      abrir: () => {},
    })
  )
  assert.match(semDados, /Sem fechamento diário/)
  assert.match(semDados, /Sem dois fechamentos para comparar/)
  assert.match(semDados, /Nenhum item\./)
})

test("integração: monitor ausente no envelope não quebra a tela", () => {
  const saida = html(
    createElement(tela.AlertaDoDia, {
      monitor: undefined,
      filiais: [],
      filtro: "acao",
      verTodos: () => {},
      abrir: () => {},
    })
  )
  assert.equal(saida, "")
})

// Percorre a árvore de elementos sem renderizar, para acionar os cliques.
function botoes(no: unknown, lista: { texto: string; onClick: () => void }[] = []) {
  if (Array.isArray(no)) for (const n of no) botoes(n, lista)
  else if (no && typeof no === "object" && "props" in no) {
    const el = no as { type: unknown; props: { children?: unknown; onClick?: () => void } }
    if (typeof el.type === "function")
      return botoes((el.type as (p: unknown) => unknown)(el.props), lista)
    if (el.type === "button" && el.props.onClick)
      lista.push({ texto: html(el), onClick: el.props.onClick })
    botoes(el.props.children, lista)
  }
  return lista
}

test("fechamento: Ver todos vai para a lista correspondente, sem alternar no clique repetido", () => {
  const item = (produto: string) => ({
    produto, filial: "1", descricao: "P" + produto, unidade: "UN", saldo: "1", variacao: 50,
  })
  const monitor = {
    fechamento: "2026-12-12",
    novas: { total: 9, semDados: false, itens: [item("1"), item("2"), item("3")] },
    acelerados: { total: 57, semDados: false, itens: [item("4"), item("5"), item("6")] },
  }
  for (const atual of ["acao", "acelerados", "novas"]) {
    const destinos: string[] = []
    const arvore = tela.AlertaDoDia({
      monitor,
      filiais: [],
      filtro: atual,
      verTodos: (c: string) => destinos.push(c),
      abrir: () => {},
    } as never)
    const ver = botoes(arvore).filter((b) => /Ver todos os/.test(b.texto))
    assert.equal(ver.length, 2)
    for (const b of ver) {
      b.onClick()
      b.onClick()
    }
    assert.deepEqual(destinos, ["novas", "novas", "acelerados", "acelerados"], atual)
  }
})
