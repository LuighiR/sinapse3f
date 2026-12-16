// Executar na raiz do frontend: node --test app/dashboard/compras/fila.test.ts
// Regras de tela da fila de reposição contra dublês da API GET /compras/fila.
// Nenhuma regra comercial é recalculada aqui: contagens, filtros e ordem vêm do servidor.
import assert from "node:assert/strict"
import { mock, test } from "node:test"
import type { Analise } from "./analise.ts"
import type { Painel, Posicao } from "./modelo.ts"
import {
  ALERTAS_LEGADOS,
  CARTOES,
  DIRECAO_PADRAO,
  LIMITE_BUSCA,
  PADRAO,
  RAPIDOS,
  TAMANHO_PAGINA,
  intervalo,
  mesclarOrdens,
  motivos,
  mudar,
  proximaOrdenacao,
  rotaFila,
  rotaItem,
  situacaoVazia,
  SEM_GRUPO_FILA,
  fonteDetalhe,
  motivosDaLinha,
  opcoesFamilia,
  revalidaCompleto,
  alternarFiltro,
  type RespostaFila,
} from "./fila.ts"
import { adiar, criarConsulta } from "./consulta-fila.ts"
import { chave, selecionarVarias } from "./reposicao.ts"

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
    saldo: "5",
    fisico: "5",
    minimo: "10",
    maximo: "20",
    estocado: true,
    estoque: "baixo",
    compra: "sem_compra",
    atrasos: 0,
    vencida: null,
    proxima: null,
    semData: false,
    dadosIncompletos: false,
    ...parcial,
    analise: analise(parcial.analise),
  }
}

function painel(estoque: Posicao[]): Painel {
  return {
    demo: true,
    editavel: true,
    podePlanejar: true,
    podeAprovar: false,
    hoje: "2026-12-14",
    versao: "v1",
    filiais: [
      { id: "f1", nome: "Matriz" },
      { id: "f2", nome: "Filial 2" },
    ],
    fornecedores: [],
    produtos: [],
    estoque,
    ordens: [],
    ofertas: [],
    fornecedoresBloqueados: [],
    fonteOfertas: "relacao",
    precos: [],
  }
}

function resposta(
  parcial: Partial<RespostaFila> & { estoque?: Posicao[] } = {}
): RespostaFila {
  const { estoque = [], ...resto } = parcial
  return {
    painel: painel(estoque),
    pagina: 1,
    tamanho: TAMANHO_PAGINA,
    total: estoque.length,
    paginas: Math.max(1, Math.ceil(estoque.length / TAMANHO_PAGINA)),
    contagens: { acao: estoque.length, todos: estoque.length },
    grupos: [],
    ...resto,
  }
}

test("padrão abre a fila em Exigem ação, página 1, por prioridade", () => {
  assert.deepEqual(PADRAO, {
    pagina: 1,
    filtro: "acao",
    busca: "",
    filial: "",
    grupo: "",
    ordem: "prioridade",
    direcao: "asc",
  })
  assert.equal(TAMANHO_PAGINA, 50)
  assert.equal(
    rotaFila(PADRAO),
    "/compras/fila?pagina=1&filtro=acao&ordem=prioridade&direcao=asc"
  )
})

test("rota envia só parâmetros preenchidos, busca aparada e limitada a 120", () => {
  const longa = "  " + "x".repeat(200) + "  "
  const url = new URL(
    "http://t" +
      rotaFila({
        ...PADRAO,
        pagina: 3,
        filtro: "risco",
        busca: longa,
        filial: "f 1",
        grupo: "Aços & Ferros",
        ordem: "dias",
      })
  )
  assert.equal(url.pathname, "/compras/fila")
  assert.equal(url.searchParams.get("pagina"), "3")
  assert.equal(url.searchParams.get("filtro"), "risco")
  assert.equal(url.searchParams.get("busca"), "x".repeat(LIMITE_BUSCA))
  assert.equal(url.searchParams.get("filial"), "f 1")
  assert.equal(url.searchParams.get("grupo"), "Aços & Ferros")
  assert.equal(url.searchParams.get("ordem"), "dias")
  const vazia = new URL("http://t" + rotaFila({ ...PADRAO, busca: "   " }))
  assert.equal(vazia.searchParams.has("busca"), false)
  assert.equal(vazia.searchParams.has("filial"), false)
  assert.equal(vazia.searchParams.has("grupo"), false)
})

test("página inválida vira 1 na rota", () => {
  for (const pagina of [0, -2, 1.5, Number.NaN]) {
    const url = new URL("http://t" + rotaFila({ ...PADRAO, pagina }))
    assert.equal(url.searchParams.get("pagina"), "1", String(pagina))
  }
})

test("Excel usa os mesmos filtros, sem página, com formato=excel", () => {
  const url = new URL(
    "http://t" +
      rotaFila(
        { ...PADRAO, pagina: 4, filtro: "atraso", busca: "parafuso" },
        "excel"
      )
  )
  assert.equal(url.searchParams.get("formato"), "excel")
  assert.equal(url.searchParams.has("pagina"), false)
  assert.equal(url.searchParams.get("filtro"), "atraso")
  assert.equal(url.searchParams.get("busca"), "parafuso")
})

test("detalhe sob demanda pede um produto codificado", () => {
  assert.equal(rotaItem("a/b c"), "/compras/item?produto=a%2Fb%20c")
})

test("trocar filtro, busca, filial, grupo, ordem ou direcao volta à página 1", () => {
  const atual = { ...PADRAO, pagina: 7 }
  for (const patch of [
    { filtro: "atraso" },
    { busca: "abc" },
    { filial: "f2" },
    { grupo: "Tubos" },
    { ordem: "codigo" as const },
    { direcao: "desc" as const },
  ]) {
    assert.equal(mudar(atual, patch).pagina, 1, JSON.stringify(patch))
  }
  const porVendas = mudar(atual, { ordem: "vendas" })
  assert.equal(porVendas.direcao, DIRECAO_PADRAO.vendas)
  assert.equal(porVendas.pagina, 1)
  assert.equal(mudar(atual, { pagina: 8 }).pagina, 8)
  assert.equal(mudar(atual, { busca: "" }), atual, "sem mudança devolve o mesmo")
  assert.equal(mudar(atual, { pagina: 0 }).pagina, 1)
})

test("proximaOrdenacao usa direção útil da coluna, depois inverte e volta para prioridade", () => {
  assert.deepEqual(proximaOrdenacao("prioridade", "asc", "vendas"), {
    ordem: "vendas",
    direcao: "desc",
  })
  assert.deepEqual(proximaOrdenacao("vendas", "desc", "vendas"), {
    ordem: "vendas",
    direcao: "asc",
  })
  assert.deepEqual(proximaOrdenacao("vendas", "asc", "vendas"), {
    ordem: "prioridade",
    direcao: "asc",
  })
  assert.deepEqual(proximaOrdenacao("vendas", "desc", "saldo"), {
    ordem: "saldo",
    direcao: "asc",
  })
  assert.deepEqual(proximaOrdenacao("saldo", "asc", "saldo"), {
    ordem: "saldo",
    direcao: "desc",
  })
  assert.deepEqual(proximaOrdenacao("saldo", "desc", "saldo"), {
    ordem: "prioridade",
    direcao: "asc",
  })
})

test("seis cartões com rótulos inequívocos e seis filtros rápidos", () => {
  assert.deepEqual(
    CARTOES.map((c) => c.chave),
    ["zerado", "atraso", "risco", "falta", "semana", "coberto"]
  )
  assert.equal(new Set(CARTOES.map((c) => c.titulo)).size, 6)
  for (const c of CARTOES) assert.ok(c.descricao.length > 10, c.chave)
  assert.deepEqual(
    RAPIDOS.map((r) => [r.chave, r.titulo]),
    [
      ["acao", "Exigem ação"],
      ["sem_compra", "Sem compra"],
      ["atraso", "Entregas atrasadas"],
      ["risco", "Risco de ruptura"],
      ["comprado", "Comprados e aguardando entrega"],
      ["todos", "Todos os produtos"],
    ]
  )
})

test("alertas antigos 4+6 continuam presentes como filtros", () => {
  const chaves = ALERTAS_LEGADOS.map((a) => a.chave)
  const visiveis = new Set([
    ...chaves,
    ...CARTOES.map((c) => c.chave),
    ...RAPIDOS.map((r) => r.chave),
  ])
  for (const antigo of [
    "falta",
    "comprado",
    "atraso",
    "pendencia",
    "urgentes",
    "mes",
    "chegaTarde",
    "semPrevisao",
    "novas",
    "acelerados",
  ])
    assert.ok(visiveis.has(antigo), antigo)
})

test("intervalo mostra início, fim e total do servidor", () => {
  assert.equal(intervalo(resposta({ total: 0, paginas: 1 })), "Nenhum item")
  assert.equal(
    intervalo(resposta({ total: 51, paginas: 2, pagina: 1 })),
    "1–50 de 51"
  )
  assert.equal(
    intervalo(resposta({ total: 51, paginas: 2, pagina: 2 })),
    "51–51 de 51"
  )
  assert.equal(
    intervalo(resposta({ total: 1234, paginas: 25, pagina: 25 })),
    "1.201–1.234 de 1.234"
  )
})

test("distingue sem pendências, busca sem resultado e leitura vazia", () => {
  const params = { ...PADRAO }
  assert.equal(
    situacaoVazia(resposta({ total: 0, contagens: { acao: 0, todos: 0 } }), params),
    "sem-dados"
  )
  assert.equal(
    situacaoVazia(
      resposta({ total: 0, contagens: { acao: 0, todos: 30 } }),
      params
    ),
    "sem-pendencias"
  )
  assert.equal(
    situacaoVazia(
      resposta({ total: 0, contagens: { acao: 0, todos: 0 } }),
      { ...params, busca: "inexistente" }
    ),
    "sem-resultado"
  )
  assert.equal(
    situacaoVazia(
      resposta({ total: 0, contagens: { atraso: 0, todos: 9 } }),
      { ...params, filtro: "atraso" }
    ),
    "filtro-vazio"
  )
  assert.equal(
    situacaoVazia(resposta({ estoque: [posicao("p", "f1")] }), params),
    null
  )
})

test("motivo visível vem dos campos da API, sem tratar nulo como zero", () => {
  const hoje = "2026-12-14"
  const textos = (p: Posicao) => motivos(p, hoje).map((m) => m.texto)
  assert.deepEqual(
    textos(posicao("a", "f1", { atrasos: 2, compra: "comprado" })),
    ["Entrega atrasada"]
  )
  assert.deepEqual(
    textos(
      posicao("b", "f1", {
        saldo: "0",
        analise: analise({ risco: "zerado" }),
      })
    ),
    ["Zerado sem compra"]
  )
  assert.deepEqual(
    textos(
      posicao("c", "f1", {
        compra: "comprado",
        analise: analise({ chegaTarde: true, sugestao: 4 }),
      })
    ),
    ["Chega depois da falta", "Pedido insuficiente"]
  )
  assert.deepEqual(
    textos(
      posicao("d", "f1", {
        compra: "comprado",
        analise: analise({ pedirAte: "2026-12-21" }),
      })
    ),
    ["Pedir até 21/12/2026"]
  )
  assert.deepEqual(
    textos(
      posicao("e", "f1", {
        compra: "comprado",
        analise: analise({ pedirAte: "2026-12-22" }),
      })
    ),
    []
  )
  assert.deepEqual(
    textos(
      posicao("f", "f1", {
        compra: "comprado",
        analise: analise({ pedirAte: "2026-12-01" }),
      })
    ),
    ["Pedido vencido em 01/12/2026"]
  )
  assert.deepEqual(
    textos(
      posicao("g", "f1", {
        estoque: "baixo",
        compra: "indeterminado",
        saldo: null,
      })
    ),
    ["Conferir dados"],
    "saldo nulo não vira zerado"
  )
  assert.deepEqual(
    textos(posicao("h", "f1", { estoque: "baixo", compra: "sem_compra" })),
    ["Abaixo do mínimo sem compra"]
  )
  assert.deepEqual(
    textos(
      posicao("i", "f1", {
        estoque: "normal",
        compra: "sem_compra",
        analise: analise({ risco: "urgente", dias: 1 }),
      })
    ),
    ["Falta em até 1 dia"]
  )
})

test("ordens da fila e do item se juntam sem duplicar", () => {
  const ordem = (id: string) => ({
    id,
    ordem: "o" + id,
    numero: id,
    produto: "p",
    filial: "f1",
    fornecedor: null,
    comprada: null,
    unidadeCompra: "UN",
    pedida: "1",
    recebida: null,
    pendente: "1",
    convertido: null,
    situacao: null,
    situacaoOrdem: "aberta",
    estado: "aberto" as const,
    entregas: [],
  })
  assert.deepEqual(
    mesclarOrdens([ordem("1"), ordem("2")], [ordem("2"), ordem("3")]).map(
      (o) => o.id
    ),
    ["1", "2", "3"]
  )
})

test("consulta descarta resposta fora de ordem e cancela a anterior", async () => {
  const consulta = criarConsulta()
  const sinais: AbortSignal[] = []
  let soltarLenta: (v: string) => void = () => {}
  const lenta = consulta.executar(
    (signal) =>
      new Promise<string>((resolve) => {
        sinais.push(signal)
        soltarLenta = resolve
      })
  )
  const rapida = consulta.executar(async (signal) => {
    sinais.push(signal)
    return "nova"
  })
  assert.equal(sinais[0].aborted, true, "a anterior é cancelada")
  assert.deepEqual(await rapida, { estado: "ok", valor: "nova" })
  soltarLenta("velha")
  assert.deepEqual(await lenta, { estado: "obsoleta" })
})

test("consulta devolve erro de rede sem lançar e cancelar invalida", async () => {
  const consulta = criarConsulta()
  const falha = await consulta.executar(async () => {
    throw new TypeError("Failed to fetch")
  })
  assert.equal(falha.estado, "erro")
  const pendente = consulta.executar(
    (signal) =>
      new Promise((_, reject) =>
        signal.addEventListener("abort", () =>
          reject(new DOMException("abortado", "AbortError"))
        )
      )
  )
  consulta.cancelar()
  assert.deepEqual(await pendente, { estado: "obsoleta" })
})

test("atualizações concorrentes: só a última página pedida é aplicada", async () => {
  const consulta = criarConsulta()
  const aplicadas: number[] = []
  const atrasos = [30, 5, 15]
  await Promise.all(
    atrasos.map(async (ms, i) => {
      const r = await consulta.executar(
        () => new Promise<number>((ok) => setTimeout(() => ok(i + 1), ms))
      )
      if (r.estado === "ok") aplicadas.push(r.valor)
    })
  )
  assert.deepEqual(aplicadas, [3])
})

test("busca com debounce envia só o último texto", () => {
  mock.timers.enable({ apis: ["setTimeout"] })
  try {
    const enviados: string[] = []
    const enviar = adiar((t: string) => enviados.push(t), 300)
    enviar("p")
    mock.timers.tick(100)
    enviar("pa")
    mock.timers.tick(100)
    enviar("par")
    mock.timers.tick(299)
    assert.deepEqual(enviados, [])
    mock.timers.tick(1)
    assert.deepEqual(enviados, ["par"])
    enviar("x")
    enviar.cancelar()
    mock.timers.tick(1000)
    assert.deepEqual(enviados, ["par"])
  } finally {
    mock.timers.reset()
  }
})

test("seleção atravessa páginas sem duplicar, mesma filial e até 100", () => {
  const nome = (id: string) => (id === "f1" ? "Matriz" : id)
  const pagina1 = Array.from({ length: 50 }, (_, i) => ({
    produto: "a" + i,
    filial: "f1",
  }))
  const pagina2 = Array.from({ length: 50 }, (_, i) => ({
    produto: "b" + i,
    filial: "f1",
  }))
  const r1 = selecionarVarias([], pagina1, nome)
  assert.ok("chaves" in r1)
  const sel1 = pagina1
  const r2 = selecionarVarias(sel1, [...pagina2, pagina1[0]], nome)
  assert.ok("chaves" in r2)
  assert.equal(r2.chaves.length, 100)
  assert.equal(new Set(r2.chaves).size, 100)
  const r3 = selecionarVarias(
    [...pagina1, ...pagina2],
    [{ produto: "c", filial: "f1" }],
    nome
  )
  assert.ok("erro" in r3 && /Limite de 100/.test(r3.erro))
  const r4 = selecionarVarias(sel1, [{ produto: "z", filial: "f2" }], nome)
  assert.ok("erro" in r4 && /Matriz/.test(r4.erro))
  assert.equal(chave({ produto: "a1", filial: "f1" }), "a1/f1")
})

// ---------- integração: regressões encontradas ao juntar api, tela e pacote ----------
test("integração: Sem grupo usa o identificador reservado da API, sem colidir com família literal", () => {
  assert.equal(SEM_GRUPO_FILA, "\u0000sem-grupo")
  const rota = rotaFila({ ...PADRAO, filtro: "todos", grupo: SEM_GRUPO_FILA })
  assert.match(rota, /[?&]grupo=%00sem-grupo(&|$)/)
  assert.deepEqual(
    opcoesFamilia(resposta({ grupos: ["Sem grupo", "Tubos"], semGrupo: true })),
    [
      { valor: "Sem grupo", titulo: "Sem grupo" },
      { valor: "Tubos", titulo: "Tubos" },
      { valor: SEM_GRUPO_FILA, titulo: "Sem grupo (sem família informada)" },
    ],
    "família literal com o mesmo nome continua distinta"
  )
  assert.deepEqual(
    opcoesFamilia(resposta({ grupos: ["Tubos"], semGrupo: true })).at(-1),
    { valor: SEM_GRUPO_FILA, titulo: "Sem grupo" }
  )
  assert.deepEqual(
    opcoesFamilia(resposta({ grupos: ["Tubos"] })).map((o) => o.valor),
    ["Tubos"],
    "sem o aviso do servidor, nenhuma opção reservada"
  )
})

test("integração: OC abre com todos os itens pelo painel completo; ficha de produto segue no item", () => {
  assert.equal(fonteDetalhe("Reposição", { ordem: "77" }), "completo")
  assert.equal(fonteDetalhe("Reposição", { produto: "p", filial: "f1" }), "item")
  assert.equal(fonteDetalhe("Relatórios", { produto: "p" }), "completo")
})

test("integração: abas Produtos, OC e Relatórios revalidam a cada 60 s; Reposição e Propostas não", () => {
  for (const aba of ["Produtos", "Ordens de compra", "Relatórios"])
    assert.equal(revalidaCompleto(aba), true, aba)
  for (const aba of ["Reposição", "Propostas"])
    assert.equal(revalidaCompleto(aba), false, aba)
})

test("integração: motivo da linha vem do servidor quando a fila o envia", () => {
  const hoje = "2026-12-14"
  const p = posicao("a", "f1", {
    compra: "comprado",
    semData: true,
    analise: analise({ sugestao: 0, pedirAte: "2026-12-16" }),
  })
  // Regra local antiga mostraria "Pedir até"; o servidor diz que é compra incerta.
  // Fechamento: texto curto que aponta a pendência da OC, sem sugerir nova compra.
  assert.deepEqual(
    motivosDaLinha({ "a/f1": ["incerto"] }, p, hoje).map((m) => m.texto),
    ["Compra sem previsão ou quantidade confirmada"]
  )
  assert.deepEqual(
    motivosDaLinha({ "a/f1": ["zerado", "falta", "iminente"] }, p, hoje).map((m) => m.texto),
    ["Zerado sem compra"],
    "zerado já diz que falta e que acaba hoje"
  )
  assert.deepEqual(motivosDaLinha({ "a/f1": [] }, p, hoje), [], "coberto sem motivo")
  assert.deepEqual(
    motivosDaLinha(undefined, p, hoje),
    motivos(p, hoje),
    "sem motivos do servidor, mantém os sinais antigos"
  )
  assert.deepEqual(
    motivosDaLinha({ "a/f1": ["desconhecido", "atraso"] }, p, hoje).map((m) => m.texto),
    ["Entrega atrasada"],
    "chave desconhecida é ignorada"
  )
})

// ---------- fechamento ----------
test("fechamento: a rota omite filtro, ordem, direcao, filial e grupo vazios ou só com espaços", () => {
  const url = new URL(
    "http://t" +
      rotaFila({ ...PADRAO, filtro: " ", ordem: "" as never, direcao: "" as never, filial: "  ", grupo: " " })
  )
  for (const k of ["filtro", "ordem", "direcao", "filial", "grupo", "busca"])
    assert.equal(url.searchParams.has(k), false, k)
  assert.equal(url.searchParams.get("pagina"), "1")
  const excel = new URL("http://t" + rotaFila({ ...PADRAO, filtro: "" }, "excel"))
  assert.equal(excel.searchParams.has("filtro"), false)
  assert.equal(excel.searchParams.get("formato"), "excel")
  // Sem Grupo (U+0000) não é espaço e continua indo.
  const sem = new URL("http://t" + rotaFila({ ...PADRAO, grupo: SEM_GRUPO_FILA }))
  assert.equal(sem.searchParams.get("grupo"), SEM_GRUPO_FILA)
})

test("fechamento: cartões alternam com Exigem ação; o mesmo clique repetido volta ao padrão", () => {
  assert.equal(alternarFiltro("acao", "atraso"), "atraso")
  assert.equal(alternarFiltro("atraso", "atraso"), "acao")
  assert.equal(alternarFiltro("atraso", "risco"), "risco")
})

test("fechamento: compra incerta sem chave semana não mostra prazo de pedido", () => {
  const hoje = "2026-12-14"
  const p = posicao("a", "f1", {
    compra: "comprado",
    semData: true,
    analise: analise({ sugestao: 0, pedirAte: "2026-12-16", dias: 0.5 }),
  })
  const textos = motivosDaLinha({ "a/f1": ["incerto", "iminente"] }, p, hoje).map((m) => m.texto)
  assert.deepEqual(textos, ["Compra sem previsão ou quantidade confirmada", "Falta em até 1 dia"])
  assert.ok(textos.every((t) => !/pedir|pedido/i.test(t)), "não sugere nova compra")
})
