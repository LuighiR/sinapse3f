// Testes de integração do frontend de Compras: prop real onConverter entre
// Propostas e Ordens (sem stubs), prévia agrupada, totais e recebimento com
// um dublê fiel do contrato da API de demonstração.
// Executar na raiz do frontend: node --test app/dashboard/compras/tela-integracao.test.ts
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { register } from "node:module"
import { test } from "node:test"

register("./propostas-teste-tsx.mjs", import.meta.url)

const { createElement } = await import("react")
const { renderToStaticMarkup } = await import("react-dom/server")
const { painel, posicao, produto } = await import("./comercial.fixture.ts")
const calc = await import("./ordens-calculo.ts")
const propostaCalc = await import("./propostas-calculo.ts")
const propostas = await import("./propostas.tsx")
const { DetalhesConteudo } = await import("./detalhes.tsx")
const { ConversaoConteudo } = await import("./conversao-proposta.tsx")

const HOJE = "2026-12-14"

function html(elemento: unknown) {
  return renderToStaticMarkup(elemento as never).replace(/\u00a0/g, " ")
}

function dadosBase() {
  return painel({
    hoje: HOJE,
    demo: true,
    editavel: true,
    podePlanejar: true,
    podeAprovar: true,
    fornecedores: [
      { id: "s1", nome: "Aços do Sul" },
      { id: "s2", nome: "Metalúrgica Pampa", ativo: true },
      { id: "s3", nome: "Fornecedor Inativo", ativo: false },
    ],
    fornecedoresBloqueados: [],
  } as never)
}

// Dublê da API de demonstração: aplica ordemLote, receber (parcial/total) e
// converterProposta sobre uma cópia em memória do painel, seguindo o contrato.
function apiSimulada(inicial: ReturnType<typeof dadosBase>) {
  const dados = structuredClone(inicial) as ReturnType<typeof dadosBase>
  let seq = 500
  let idSeq = 100
  const agora = HOJE

  function novoId(prefixo: string) {
    idSeq += 1
    return prefixo + "-" + idSeq
  }

  function criarOrdens(
    grupos: { fornecedor: string | null; itens: { produto: string; quantidade: number; precoCompra: number | null; data: string | null }[] }[],
    comando: {
      emissao: string
      condicaoPagamento: string | null
      data: string | null
      propostaId: string | null
    }
  ) {
    const criadas: string[] = []
    for (const grupo of grupos) {
      seq += 1
      const ordemId = "oc-" + seq
      const numero = String(4800 + seq)
      criadas.push(ordemId)
      for (const item of grupo.itens) {
        const cadastro = dados.produtos.find((p) => p.id === item.produto)
        assert.ok(cadastro, "produto existe no catálogo")
        const previsao = item.data ?? comando.data
        const entregaId = ordemId + "-e-" + item.produto
        dados.ordens.push({
          id: ordemId + "-" + item.produto,
          ordem: ordemId,
          numero,
          produto: item.produto,
          filial: "f1",
          fornecedor: grupo.fornecedor,
          comprada: comando.emissao,
          emissao: comando.emissao,
          unidadeCompra: cadastro.unidade,
          pedida: String(item.quantidade),
          recebida: "0",
          pendente: String(item.quantidade),
          convertido: String(item.quantidade),
          situacao: "confirmada",
          situacaoOrdem: "confirmada",
          estado: "aberto",
          precoCompra: item.precoCompra === null ? null : String(item.precoCompra),
          condicaoPagamento: comando.condicaoPagamento,
          propostaId: comando.propostaId,
          previsaoGeral: comando.data,
          entregas: [
            {
              id: entregaId,
              data: previsao,
              situacao: "pendente",
              quantidade: String(item.quantidade),
            },
          ],
        } as never)
      }
    }
    return criadas
  }

  return {
    get dados() {
      return dados
    },
    aplicar(comando: Record<string, unknown>) {
      if (comando.tipo === "ordemLote") {
        const c = comando as {
          filial: string
          fornecedor: string
          emissao: string
          data: string | null
          condicaoPagamento: string | null
          itens: { produto: string; quantidade: number; precoCompra: number | null; data: string | null }[]
        }
        const antes = dados.ordens.length
        criarOrdens([{ fornecedor: c.fornecedor, itens: c.itens }], {
          emissao: c.emissao,
          condicaoPagamento: c.condicaoPagamento,
          data: c.data,
          propostaId: null,
        })
        return { ...dados, ordens: dados.ordens.slice(antes) }
      }
      if (comando.tipo === "receber") {
        const c = comando as { entrega: string; quantidade?: number }
        const item = dados.ordens.find((o) =>
          o.entregas.some((e) => e.id === c.entrega)
        )
        assert.ok(item, "parcela existe")
        const entrega = item.entregas.find((e) => e.id === c.entrega)!
        assert.equal(entrega.situacao, "pendente", "parcela pendente")
        const pendente = Number(item.pendente ?? "0")
        const receber = c.quantidade ?? Number(entrega.quantidade ?? "0")
        assert.ok(receber > 0 && receber <= pendente + 1e-9, "quantidade cabe no saldo")
        const restante = Number((pendente - receber).toFixed(6))
        entrega.quantidade = String(receber)
        entrega.situacao = "recebida"
        entrega.recebidaEm = agora
        if (restante > 0) {
          item.entregas.push({
            id: novoId("parcela"),
            data: entrega.data,
            situacao: "pendente",
            quantidade: String(restante),
          })
        }
        item.recebida = String(Number(item.recebida ?? "0") + receber)
        item.pendente = String(restante)
        item.convertido = String(restante)
        item.situacao = restante > 0 ? "parcial" : "recebida"
        const grupo = dados.ordens.filter((o) => o.ordem === item.ordem)
        const saldoOrdem = grupo.reduce((s, o) => s + Number(o.pendente ?? "0"), 0)
        const situacao = saldoOrdem > 0 ? "parcial" : "recebida"
        for (const o of grupo) {
          o.situacaoOrdem = situacao
          o.estado = saldoOrdem > 0 ? "aberto" : "encerrado"
        }
        return dados
      }
      if (comando.tipo === "converterProposta") {
        const c = comando as {
          propostaId: string
          revisao: number
          emissao: string
          data: string | null
          condicaoPagamento: string | null
          itens: { produto: string; precoCompra: number | null; data: string | null }[]
        }
        const proposta = propostasAprovada()
        assert.equal(c.propostaId, proposta.id)
        assert.equal(c.revisao, proposta.revisao)
        assert.equal(
          dados.ordens.some((o) => o.propostaId === proposta.id),
          false,
          "proposta ainda não convertida"
        )
        assert.deepEqual(
          c.itens.map((i) => i.produto).sort(),
          proposta.itens.map((i) => i.produto).sort()
        )
        const grupos = new Map<string, { fornecedor: string; itens: { produto: string; quantidade: number; precoCompra: number | null; data: string | null }[] }>()
        for (const itemProposta of proposta.itens) {
          const enviado = c.itens.find((i) => i.produto === itemProposta.produto)!
          const fornecedor =
            itemProposta.fornecedor ?? proposta.fornecedor ?? ""
          const precoAprovado =
            typeof itemProposta.precoCompra === "number" && itemProposta.precoCompra > 0
              ? itemProposta.precoCompra
              : null
          const precoCompra = precoAprovado ?? enviado.precoCompra
          const grupo = grupos.get(fornecedor) ?? { fornecedor, itens: [] }
          grupo.itens.push({
            produto: itemProposta.produto,
            quantidade: itemProposta.quantidade,
            precoCompra,
            data: enviado.data,
          })
          grupos.set(fornecedor, grupo)
        }
        const antes = dados.ordens.length
        criarOrdens([...grupos.values()], {
          emissao: c.emissao,
          condicaoPagamento: c.condicaoPagamento,
          data: c.data,
          propostaId: proposta.id,
        })
        return { ...dados, ordens: dados.ordens.slice(antes) }
      }
      throw new Error("comando não suportado: " + String(comando.tipo))
    },
  }
}

function propostasAprovada() {
  return {
    id: "prop-1abcdef",
    revisao: 3,
    status: "aprovada" as const,
    filial: "f1",
    fornecedor: "s2",
    fornecedorNome: "Metalúrgica Pampa",
    previsao: "2026-12-20",
    parcial: false,
    justificativa: "",
    motivo: null,
    criadaEm: "2026-12-14T10:00:00.000Z",
    atualizadaEm: "2026-12-14T11:00:00.000Z",
    enviadaEm: "2026-12-14T10:30:00.000Z",
    filialNome: "Matriz",
    itens: [
      {
        produto: "p1",
        codigo: "FC01",
        descricao: "Ferro chato 01",
        unidade: "KG",
        quantidade: 2,
        saldo: 5,
        minimo: 1,
        maximo: 20,
        aCaminho: 0,
        sugestao: 2,
        mediaDia: 1,
        dias: 5,
        excesso: 0,
        preco: 12.5,
        fornecedor: "s1",
        fornecedorNome: "Aços do Sul",
        fornecedorExplicito: true,
        precoCompra: 10.5,
        fornecedorConfirmado: true,
      },
      {
        produto: "p2",
        codigo: "FC02",
        descricao: "Chapa galvanizada",
        unidade: "UN",
        quantidade: 5,
        saldo: 5,
        minimo: 1,
        maximo: 20,
        aCaminho: 0,
        sugestao: 5,
        mediaDia: 1,
        dias: 5,
        excesso: 0,
        preco: null,
        fornecedor: "s2",
        fornecedorNome: "Metalúrgica Pampa",
        fornecedorExplicito: true,
        precoCompra: null,
        fornecedorConfirmado: true,
      },
    ],
  }
}

test("page.tsx entrega a prop real onConverter a Propostas via propsConversaoProposta (sem stub)", () => {
  const fonte = readFileSync(new URL("./page.tsx", import.meta.url), "utf8")
  assert.match(fonte, /propsConversaoProposta\(\s*dadosCompletos,/)
  assert.match(
    fonte,
    /<Propostas[\s\S]*?\{\.\.\.propsConversaoProposta\([\s\S]*?\}\)\}[\s\S]*?\/>/
  )
  assert.ok(!/onConverter=\{\s*undefined/.test(fonte))
})

test("propsConversaoProposta só entrega onConverter em demo editável e repassa a proposta", () => {
  const recebidas: unknown[] = []
  const abrir = (p: unknown) => recebidas.push(p)
  const editavel = calc.propsConversaoProposta({ demo: true, editavel: true }, abrir)
  assert.equal(typeof editavel.onConverter, "function")
  editavel.onConverter?.(propostasAprovada())
  assert.equal(recebidas.length, 1)
  assert.equal((recebidas[0] as { id: string }).id, "prop-1abcdef")
  assert.deepEqual(
    calc.propsConversaoProposta({ demo: false, editavel: true }, abrir),
    {}
  )
  assert.deepEqual(
    calc.propsConversaoProposta({ demo: true, editavel: false }, abrir),
    {}
  )
})

test("fluxo real: DetalheProposta com onConverter real, prévia agrupada, conversão em 2 OCs vinculadas e sem repetição", () => {
  const dados = dadosBase()
  const proposta = propostasAprovada()
  const recebidas: unknown[] = []
  const onConverter = (p: unknown) => recebidas.push(p)

  // 1) Tela real de Propostas aceita a prop e mostra o botão explícito só na aprovada.
  const telaProposta = html(
    createElement(propostas.DetalheProposta, {
      dados,
      proposta,
      atualizar: null,
      voltar: () => {},
      abrirRascunho: () => {},
      decidir: async () => {},
      onConverter,
    })
  )
  assert.match(telaProposta, /data-acao="converter"/)
  assert.ok(telaProposta.includes("Converter em ordens simuladas"))

  // 2) O caminho chamado pelo clique (executarConversao) só dispara para aprovada
  // e entrega o contrato real PropostaConversao, com fornecedor efetivo e preço.
  assert.equal(propostaCalc.podeConverter(proposta as never, 0), true)
  assert.equal(
    propostaCalc.executarConversao(proposta as never, 0, onConverter as never, false),
    true
  )
  assert.equal(recebidas.length, 1)
  const payload = recebidas[0] as {
    id: string
    revisao: number
    filial: string
    fornecedor: string | null
    previsao: string | null
    itens: { produto: string; quantidade: number; fornecedor?: string | null; precoCompra?: number | null }[]
  }
  assert.equal(payload.id, "prop-1abcdef")
  assert.equal(payload.filial, "f1")
  assert.deepEqual(payload.itens, [
    { produto: "p1", quantidade: 2, fornecedor: "s1", precoCompra: 10.5 },
    { produto: "p2", quantidade: 5, fornecedor: "s2", precoCompra: null },
  ])
  // Pendente nunca chama o callback.
  assert.equal(
    propostaCalc.executarConversao(
      { ...(proposta as object), status: "pendente" } as never,
      0,
      onConverter as never,
      false
    ),
    false
  )

  // 3) Ordens recebe o payload real, agrupa por fornecedor e monta a prévia.
  const { grupos, problemas } = calc.gruposConversao(payload as never, dados as never)
  assert.deepEqual(problemas, [])
  assert.deepEqual(
    grupos.map((g: { fornecedor: string | null; itens: unknown[] }) => [g.fornecedor, g.itens.length]),
    [
      ["s1", 1],
      ["s2", 1],
    ]
  )
  const previa = html(
    createElement(ConversaoConteudo, {
      dados,
      proposta: payload,
      fechar: () => {},
      salvar: async () => {},
    })
  )
  assert.ok(previa.includes("Aços do Sul") && previa.includes("Metalúrgica Pampa"))
  assert.ok(previa.includes("Converter em 2 ordens"))
  assert.match(previa, /aria-label="Preço unitário de Ferro chato 01"[^>]*readOnly=""/)
  assert.ok(previa.includes("Filial (travada pela proposta)"))

  // 4) Comando montado sem quantidade/filial/fornecedor do navegador; preço
  // aprovado prevalece; API simulada cria uma OC por fornecedor, vinculadas.
  const estado = calc.estadoInicialConversao(payload as never, HOJE)
  estado.linhas.p1.precoCompra = "1" // tentativa de trocar preço aprovado
  estado.linhas.p2.precoCompra = "7,25"
  estado.linhas.p2.data = "2026-12-22"
  estado.condicaoPagamento = "30 dias"
  const { comando, erros } = calc.validarConversao(
    dados as never,
    { proposta: payload as never, ...estado },
    HOJE
  )
  assert.deepEqual(erros, [])
  assert.ok(comando)
  for (const chave of ["filial", "fornecedor", "quantidade"]) {
    assert.equal(chave in comando, false, chave)
  }
  for (const item of comando.itens) {
    assert.deepEqual(Object.keys(item).sort(), ["data", "precoCompra", "produto"])
  }
  const api = apiSimulada(dados)
  const resposta = api.aplicar(comando as unknown as Record<string, unknown>)
  const novas = resposta.ordens.filter(
    (o: { propostaId?: string | null }) => o.propostaId === payload.id
  )
  const gruposOc = calc.agruparOrdens(novas)
  assert.equal(gruposOc.length, 2, "uma OC por fornecedor")
  assert.deepEqual(
    gruposOc.map((g: { base: { fornecedor: string | null } }) => g.base.fornecedor).sort(),
    ["s1", "s2"]
  )
  const ocS1 = gruposOc.find(
    (g: { base: { fornecedor: string | null } }) => g.base.fornecedor === "s1"
  )!
  const ocS2 = gruposOc.find(
    (g: { base: { fornecedor: string | null } }) => g.base.fornecedor === "s2"
  )!
  assert.equal(ocS1.itens[0].pedida, "2")
  assert.equal(ocS1.itens[0].precoCompra, "10.5", "preço aprovado preservado")
  assert.equal(ocS2.itens[0].pedida, "5")
  assert.equal(ocS2.itens[0].precoCompra, "7.25", "preço informado usado sem aprovado")
  assert.equal(ocS2.itens[0].entregas[0].data, "2026-12-22")
  assert.deepEqual(calc.resumoValoresOrdem(ocS1.itens as never).total, 21)
  assert.deepEqual(calc.resumoValoresOrdem(ocS2.itens as never).total, 36.25)

  // 5) Painel atualizado: OCs vinculadas aparecem e bloqueiam nova conversão.
  const atualizado = resposta as unknown as Parameters<
    typeof propostas.DetalheProposta
  >[0]["dados"]
  assert.equal(calc.ocsDaProposta(atualizado.ordens, payload.id).length, 2)
  assert.equal(propostaCalc.podeConverter(proposta as never, 2), false)
  const telaDepois = html(
    createElement(propostas.DetalheProposta, {
      dados: atualizado,
      proposta,
      atualizar: null,
      voltar: () => {},
      abrirRascunho: () => {},
      decidir: async () => {},
      onConverter,
    })
  )
  assert.match(telaDepois, /já foi convertida/i)
  assert.ok(!telaDepois.includes('data-acao="converter"'))
})

test("conversão recusa item não estocado na filial e identifica o código na tela", () => {
  const base = dadosBase()
  const dados = {
    ...base,
    produtos: [
      ...base.produtos,
      produto({ id: "p9", codigo: "4020", descricao: "Produto bloqueado", unidade: "UN" }),
    ],
    estoque: [
      ...base.estoque,
      posicao({ produto: "p9", filial: "f1", estocado: false }),
    ],
  }
  const proposta = {
    ...propostasAprovada(),
    itens: [
      { produto: "p1", quantidade: 2, fornecedor: "s1", precoCompra: 10.5 },
      { produto: "p9", quantidade: 3, fornecedor: "s2", precoCompra: null },
    ],
  }
  const { grupos, problemas } = calc.gruposConversao(proposta as never, dados as never)
  assert.equal(grupos.length, 2, "os dois fornecedores seguem na prévia")
  assert.ok(
    problemas.some((p: string) => /não estocado/i.test(p) && p.includes("4020")),
    "o problema identifica o item pelo código"
  )
  const estado = calc.estadoInicialConversao(proposta as never, HOJE)
  estado.linhas.p9.precoCompra = "5"
  const { comando, erros } = calc.validarConversao(
    dados as never,
    { proposta: proposta as never, ...estado },
    HOJE
  )
  assert.equal(comando, null, "o lote inteiro fica bloqueado, mesmo com o outro fornecedor válido")
  assert.ok(erros.some((e: { mensagem: string }) => /4020/.test(e.mensagem)))
  const tela = html(
    createElement(ConversaoConteudo, {
      dados: dados as never,
      proposta: proposta as never,
      fechar: () => {},
      salvar: async () => {},
    })
  )
  assert.match(tela, /não estocado/i)
  assert.match(tela, /Código do produto: 4020/)
  assert.match(tela, /<button[^>]*disabled=""[^>]*>Converter em 2 ordens/)
})

test("estadoInicialConversao sugere a previsão aprovada só quando válida e campo vazio registra desconhecida", () => {
  const dados = dadosBase()
  const valida = calc.estadoInicialConversao({ ...propostasAprovada(), previsao: "2026-12-20" }, HOJE)
  assert.equal(valida.data, "2026-12-20")
  for (const previsao of ["2026-12-13", "2026-02-30", "20/12/2026", "", null]) {
    const estado = calc.estadoInicialConversao({ ...propostasAprovada(), previsao }, HOJE)
    assert.equal(estado.data, "", "previsão inválida ou passada não é sugerida: " + String(previsao))
  }
  const semPreco = calc.validarConversao(
    dados,
    { proposta: propostasAprovada(), ...valida, data: "" },
    HOJE
  )
  assert.equal(semPreco.comando, null)
  assert.ok(semPreco.erros.some((e) => /preço/i.test(e.mensagem)))
  const { comando, erros } = calc.validarConversao(
    dados,
    {
      proposta: propostasAprovada(),
      ...valida,
      data: "",
      linhas: { ...valida.linhas, p2: { precoCompra: "7,25", data: "" } },
    },
    HOJE
  )
  assert.deepEqual(erros, [])
  assert.ok(comando)
  assert.equal(comando.data, null, "apagar a data envia null (desconhecida), sem herdar a previsão aprovada")
  assert.ok(comando.itens.every((i) => i.data === null))
  const tela = html(
    createElement(ConversaoConteudo, {
      dados,
      proposta: propostasAprovada(),
      fechar: () => {},
      salvar: async () => {},
    })
  )
  assert.match(tela, /desconhecida/i)
  assert.match(tela, /aria-label="Previsão geral de entrega"[^>]*value="2026-12-20"/)
})

test("diálogo de restauração avisa que ordens simuladas e vínculos são apagados e permite converter de novo", async () => {
  const mod = await import("./simulador.tsx")
  const aviso: string = mod.AVISO_RESTAURACAO
  assert.match(aviso, /ordens de compra simuladas/i)
  assert.match(aviso, /vínculos/i)
  assert.match(aviso, /convertida novamente/i)
  assert.match(aviso, /propostas internas (são preservadas|não são apagadas)/i)
  const tela = html(
    createElement(mod.Simulador, {
      dados: dadosBase(),
      dialogo: { tipo: "restaurar" },
      fechar: () => {},
      salvar: async () => {},
    } as never)
  )
  if (tela.includes("Restaurar exemplos")) {
    assert.ok(tela.includes(aviso), "o texto do aviso aparece no diálogo real")
  } else {
    const fonte = readFileSync(new URL("./simulador.tsx", import.meta.url), "utf8")
    assert.match(fonte, /\?\s*AVISO_RESTAURACAO\b/, "o diálogo real usa o aviso")
  }
})

test("erro 400 da conversão preserva a mensagem de domínio para a tela explicar o item bloqueado", async () => {
  const { ApiError, userFacingError } = await import("../../../lib/api-errors.ts")
  const erro = new ApiError(400, "Item inativo para compra. Código do produto: 4020.")
  assert.equal(erro.serverMessage, "Item inativo para compra. Código do produto: 4020.")
  assert.equal(userFacingError(erro, "fallback"), "fallback")
  assert.equal(new ApiError(400, { campo: "x" }).serverMessage, undefined)
  const fonte = readFileSync(new URL("./page.tsx", import.meta.url), "utf8")
  assert.match(fonte, /error\.serverMessage/)
})
test("ordem em lote, totais e recebimento parcial/total batem com o contrato da API simulada", async () => {
  const inicial = dadosBase()
  const dados = {
    ...inicial,
    produtos: [
      produto({ id: "p1", codigo: "FC01", descricao: "Ferro chato 01", unidade: "KG" }),
      produto({ id: "p2", codigo: "FC02", descricao: "Chapa galvanizada", unidade: "UN" }),
      ...inicial.produtos.filter((p) => p.id !== "p1" && p.id !== "p2"),
    ],
    estoque: [
      posicao({ produto: "p1", filial: "f1" }),
      posicao({ produto: "p2", filial: "f1" }),
      ...inicial.estoque.filter(
        (p) => !((p.produto === "p1" || p.produto === "p2") && p.filial === "f1")
      ),
    ],
  }
  const { comando, erros } = calc.validarOrdemLote(
    dados as never,
    {
      filial: "f1",
      fornecedor: "s1",
      emissao: HOJE,
      data: "2026-12-20",
      condicaoPagamento: "30 dias",
      linhas: [
        { chave: "l1", produto: "p1", quantidade: "10", precoCompra: "10,50", data: "" },
        { chave: "l2", produto: "p2", quantidade: "5", precoCompra: "2,50", data: "2026-12-22" },
      ],
    },
    HOJE
  )
  assert.deepEqual(erros, [])
  assert.ok(comando)
  const api = apiSimulada(dados as never)
  const aposCriar = api.aplicar(comando as unknown as Record<string, unknown>)
  const grupos = calc.agruparOrdens(aposCriar.ordens)
  assert.equal(grupos.length, 1, "uma OC com dois itens")
  const oc = grupos[0]
  const resumo = calc.resumoValoresOrdem(oc.itens as never)
  assert.equal(resumo.completo, true)
  assert.equal(resumo.total, 117.5, "10*10,5 + 5*2,5")
  assert.equal(calc.textoResumoValoresOrdem(resumo), "Total da ordem: R$ 117,50")

  // Recebimento parcial 3 de 10 no primeiro item.
  const itemP1 = oc.itens.find((i: { produto: string }) => i.produto === "p1")!
  const parcela = itemP1.entregas[0]
  const lido = calc.lerRecebimento("3", parcela.quantidade)
  assert.deepEqual(lido, { quantidade: 3, erro: null })
  const recebidoParcial = api.aplicar(
    calc.comandoRecebimento(parcela.id, lido.quantidade) as unknown as Record<string, unknown>
  )
  const grupoPosParcial = calc.agruparOrdens(recebidoParcial.ordens).find(
    (g: { id: string }) => g.id === oc.id
  )!
  const p1Pos = grupoPosParcial.itens.find((i: { produto: string }) => i.produto === "p1")!
  assert.equal(p1Pos.recebida, "3")
  assert.equal(p1Pos.pendente, "7")
  assert.equal(p1Pos.situacao, "parcial")
  assert.equal(p1Pos.situacaoOrdem, "parcial")
  assert.equal(p1Pos.entregas.length, 2)
  const recebida = p1Pos.entregas.find((e) => e.situacao === "recebida")!
  const restante = p1Pos.entregas.find((e) => e.situacao === "pendente")!
  assert.equal(recebida.recebidaEm, HOJE)
  assert.equal(recebida.quantidade, "3")
  assert.equal(restante.data, parcela.data, "previsão do restante preservada")
  assert.equal(restante.quantidade, "7")
  // Totais da OC continuam pelos pedidos (não pelo recebido).
  assert.equal(calc.resumoValoresOrdem(grupoPosParcial.itens as never).total, 117.5)
  assert.match(calc.resumoPendente(grupoPosParcial as never), /7 kg/)

  // Tela de detalhes reflete o recebimento parcial e os totais.
  const detalhe = html(
    createElement(DetalhesConteudo, {
      dados: recebidoParcial,
      detalhe: { ordem: oc.id },
      fechar: () => {},
      abrir: () => {},
    })
  )
  assert.ok(detalhe.includes("Recebida em 14/12/2026"))
  assert.ok(detalhe.includes("Total da ordem: R$ 117,50"))
  assert.ok(detalhe.includes("30 dias"))

  // Baixa final do saldo (7) sem quantidade = recebe todo o saldo da parcela.
  const lidoFinal = calc.lerRecebimento("", restante.quantidade)
  assert.equal(lidoFinal.quantidade, null)
  const comandoFinal = calc.comandoRecebimento(restante.id, lidoFinal.quantidade)
  assert.equal("quantidade" in comandoFinal, false)
  const recebidoTotal = api.aplicar(comandoFinal as unknown as Record<string, unknown>)
  const grupoFinal = calc.agruparOrdens(recebidoTotal.ordens).find(
    (g: { id: string }) => g.id === oc.id
  )!
  const p1Final = grupoFinal.itens.find((i: { produto: string }) => i.produto === "p1")!
  assert.equal(p1Final.recebida, "10")
  assert.equal(p1Final.pendente, "0")
  assert.equal(p1Final.situacao, "recebida")
  assert.equal(grupoFinal.itens.every((i) => i.situacao === "recebida"), false, "p2 segue pendente")
  assert.equal(p1Final.estado, "aberto", "OC global segue aberta enquanto p2 pendente")
  assert.equal(calc.resumoValoresOrdem(grupoFinal.itens as never).total, 117.5)

  // Excesso de recebimento é recusado antes de chamar a API.
  const itemP2 = grupoFinal.itens.find((i: { produto: string }) => i.produto === "p2")!
  assert.match(
    calc.lerRecebimento("5,1", itemP2.pendente).erro ?? "",
    /maior que a parcela/
  )
})
