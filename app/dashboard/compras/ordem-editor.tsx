"use client"

import { useMemo, useRef, useState, type FormEvent } from "react"
import { FlaskConical, Plus, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { textoOrdemEmAberto } from "./aviso-ordem"
import type { Dialogo, Painel, Posicao } from "./modelo"
import { ordensEmAberto } from "./reposicao"
import {
  LIMITE_CONDICAO,
  LIMITE_ITENS_ORDEM,
  adicionarLinha,
  atualizarLinha,
  formatarMoeda,
  fornecedorInativo,
  lerDecimal,
  linhaVazia,
  produtosDaFilial,
  reduzirTrocaFilial,
  removerLinha,
  resumoValores,
  subtotalLinha,
  textoResumoValores,
  validarOrdemLote,
  vinculoBloqueado,
  type EstadoTrocaFilial,
  type LinhaOrdem,
} from "./ordens-calculo"
import f from "./ficha.module.css"

type DialogoOrdem = Extract<Dialogo, { tipo: "ordem" }>

const classesFormulario =
  "grid gap-4 [&_input]:rounded-lg [&_label]:grid [&_label]:gap-1.5 [&_label]:font-medium [&_select]:h-10 [&_select]:w-full [&_select]:min-w-0 [&_select]:rounded-lg [&_select]:border [&_select]:bg-background [&_select]:px-2"

export function AvisoTrocaFilial({
  dados,
  filialAtual,
  filialNova,
  enviando,
  onConfirmar,
  onCancelar,
}: {
  dados: Pick<Painel, "filiais">
  filialAtual: string
  filialNova: string
  enviando: boolean
  onConfirmar: () => void
  onCancelar: () => void
}) {
  const nomeAtual =
    dados.filiais.find((f) => f.id === filialAtual)?.nome ?? filialAtual
  const nomeNova =
    dados.filiais.find((f) => f.id === filialNova)?.nome ?? filialNova
  return (
    <div
      role="alertdialog"
      aria-label="Confirmar troca de filial"
      className="grid gap-3 rounded-xl border border-amber-600/40 bg-amber-500/10 px-3 py-3 text-sm"
    >
      <p>
        <strong>Trocar para {nomeNova}?</strong> A troca de filial limpa as
        linhas já preenchidas desta ordem (produtos, quantidades, preços e
        datas). Se cancelar, a filial {nomeAtual}, os itens, os preços e as
        datas continuam como estão.
      </p>
      <div className="flex flex-wrap justify-end gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={enviando}
          onClick={onCancelar}
        >
          Manter filial atual
        </Button>
        <Button
          type="button"
          size="sm"
          disabled={enviando}
          onClick={onConfirmar}
        >
          Confirmar troca
        </Button>
      </div>
    </div>
  )
}

export function OrdemEditor({
  dados,
  dialogo,
  fechar,
  salvar,
  abrirOrdem,
}: {
  dados: Painel
  dialogo: DialogoOrdem
  fechar: () => void
  salvar: (comando: Record<string, unknown>) => Promise<void>
  abrirOrdem?: (ordem: string) => void
}) {
  return (
    <Dialog
      open
      onOpenChange={(aberto) => {
        if (!aberto) fechar()
      }}
    >
      <DialogContent
        className="max-h-[92svh] overflow-y-auto rounded-2xl sm:max-w-3xl"
        showCloseButton
      >
        <DialogHeader>
          <DialogTitle>Ordem de compra simulada</DialogTitle>
          <DialogDescription>
            Monte uma ordem com vários produtos da mesma filial. Os dados
            ficam no banco local da demonstração e não alteram o ERP.
          </DialogDescription>
        </DialogHeader>
        <OrdemEditorConteudo
          dados={dados}
          filialInicial={dialogo.filial}
          posicaoInicial={dialogo.posicao}
          fechar={fechar}
          salvar={salvar}
          abrirOrdem={abrirOrdem}
        />
      </DialogContent>
    </Dialog>
  )
}

export function OrdemEditorConteudo({
  dados,
  filialInicial,
  posicaoInicial,
  fechar,
  salvar,
  abrirOrdem,
}: {
  dados: Painel
  filialInicial?: string
  posicaoInicial?: Posicao
  fechar: () => void
  salvar: (comando: Record<string, unknown>) => Promise<void>
  abrirOrdem?: (ordem: string) => void
}) {
  const primeiraFilial =
    posicaoInicial?.filial ||
    filialInicial ||
    dados.filiais[0]?.id ||
    ""
  const [troca, setTroca] = useState<EstadoTrocaFilial>(() => ({
    filial: primeiraFilial,
    pendente: null,
    linhas: [linhaVazia("linha-1", posicaoInicial?.produto ?? "")],
  }))
  const { filial, linhas, pendente: filialPendente } = troca
  const [fornecedor, setFornecedor] = useState(() => {
    const elegiveis = dados.fornecedores.filter(
      (x) => !fornecedorInativo(x)
    )
    return elegiveis.length === 1 ? elegiveis[0].id : ""
  })
  const [emissao, setEmissao] = useState(dados.hoje || "")
  const [dataGeral, setDataGeral] = useState("")
  const [condicaoPagamento, setCondicaoPagamento] = useState("")
  const [erros, setErros] = useState<string[]>([])
  const [tentou, setTentou] = useState(false)
  const [ordemPendente, setOrdemPendente] = useState<{
    ordem: string
    numero: string
  } | null>(null)
  const [enviando, setEnviando] = useState(false)
  const trava = useRef(false)
  const proximaChave = useRef(2)

  const produtos = useMemo(
    () => produtosDaFilial(dados, filial),
    [dados, filial]
  )
  const idsDisponiveis = useMemo(
    () => new Set(produtos.map((p) => p.id)),
    [produtos]
  )
  const fornecedoresPorId = useMemo(
    () => new Map(dados.fornecedores.map((f) => [f.id, f.nome])),
    [dados.fornecedores]
  )
  const nomeFornecedor = (id: string | null) =>
    id ? (fornecedoresPorId.get(id) ?? "Fornecedor não informado") : ""
  const resumo = useMemo(() => resumoValores(linhas), [linhas])
  const textoTotal = textoResumoValores(resumo)
  const fornecedores = dados.fornecedores
  const semProdutos = produtos.length === 0
  const podeAdicionar =
    !enviando &&
    linhas.length < LIMITE_ITENS_ORDEM &&
    linhas.length < produtos.length

  function novaChave() {
    const chave = "linha-" + proximaChave.current
    proximaChave.current += 1
    return chave
  }

  function mudarFilial(valor: string) {
    if (enviando) return
    const chave = novaChave()
    setErros([])
    setTentou(false)
    setOrdemPendente(null)
    // Com produto ou valores já preenchidos a troca só fica pendente; o
    // reducer não altera filial, itens, preços nem datas até a confirmação.
    setTroca((atual) =>
      reduzirTrocaFilial(atual, {
        tipo: "solicitar",
        filial: valor,
        disponiveis: produtosDaFilial(dados, valor),
        chave,
      })
    )
  }

  function confirmarTrocaFilial() {
    if (enviando || !filialPendente) return
    const destino = filialPendente
    const chave = novaChave()
    setErros([])
    setTentou(false)
    setOrdemPendente(null)
    setTroca((atual) =>
      reduzirTrocaFilial(atual, {
        tipo: "confirmar",
        disponiveis: produtosDaFilial(dados, destino),
        chave,
      })
    )
  }

  function cancelarTrocaFilial() {
    setTroca((atual) => reduzirTrocaFilial(atual, { tipo: "cancelar" }))
  }

  function adicionar() {
    const chave = novaChave()
    setTroca((atual) => ({
      ...atual,
      linhas: adicionarLinha(atual.linhas, chave, produtos),
    }))
  }

  function remover(chave: string) {
    setTroca((atual) => ({
      ...atual,
      linhas: removerLinha(atual.linhas, chave),
    }))
  }

  function mudarLinha(
    chave: string,
    campo: keyof Omit<LinhaOrdem, "chave">,
    valor: string
  ) {
    setTroca((atual) => ({
      ...atual,
      linhas: atualizarLinha(atual.linhas, chave, campo, valor),
    }))
  }

  function avisoDaLinha(linha: LinhaOrdem) {
    if (!linha.produto) return ""
    if (!idsDisponiveis.has(linha.produto))
      return "Produto sem posição de estoque nesta filial."
    if (linhas.filter((l) => l.produto === linha.produto).length > 1)
      return "Produto repetido. Cada produto pode aparecer uma vez."
    if (fornecedor && vinculoBloqueado(dados, linha.produto, fornecedor))
      return "Vínculo deste produto com o fornecedor está bloqueado."
    if (linha.data && emissao && linha.data < emissao)
      return "A previsão do item não pode ser anterior à emissão."
    return ""
  }

  async function enviar(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (enviando || trava.current || filialPendente) return
    setTentou(true)
    const { comando, erros: encontrados } = validarOrdemLote(
      dados,
      {
        filial,
        fornecedor,
        emissao,
        data: dataGeral || null,
        condicaoPagamento,
        linhas,
      },
      dados.hoje
    )
    if (!comando) {
      setErros(encontrados.map((erro) => erro.mensagem))
      return
    }
    setErros([])
    trava.current = true
    setEnviando(true)
    try {
      await salvar(comando)
    } catch (error) {
      setErros([
        error instanceof Error ? error.message : "Não foi possível salvar.",
      ])
    } finally {
      trava.current = false
      setEnviando(false)
    }
  }

  return (
    <form onSubmit={enviar} className={classesFormulario} noValidate>
      <div className={f.demo} role="note">
        <p>
          <FlaskConical size={15} aria-hidden="true" />
          <span>
            <strong>Simulação do ERP na demonstração.</strong> A ordem criada
            aqui é simulada, com um ou mais itens, e não altera o ERP real nem
            cria proposta interna.
          </span>
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <label>
          Filial
          <select
            aria-label="Filial"
            value={filial}
            disabled={enviando}
            onChange={(e) => mudarFilial(e.target.value)}
          >
            {dados.filiais.length === 0 && (
              <option value="">Sem filiais cadastradas</option>
            )}
            {dados.filiais.map((item) => (
              <option key={item.id} value={item.id}>
                {item.nome}
              </option>
            ))}
          </select>
        </label>
        <label>
          Fornecedor
          <select
            aria-label="Fornecedor"
            value={fornecedor}
            disabled={enviando}
            onChange={(e) => setFornecedor(e.target.value)}
          >
            <option value="">Selecione o fornecedor</option>
            {fornecedores.map((item) => {
              const inativo = fornecedorInativo(item)
              return (
                <option key={item.id} value={item.id} disabled={inativo}>
                  {item.nome}
                  {inativo ? " (inativo)" : ""}
                </option>
              )
            })}
          </select>
        </label>
        <label>
          Emissão
          <Input
            type="date"
            aria-label="Emissão"
            value={emissao}
            max={dados.hoje || undefined}
            disabled={enviando}
            onChange={(e) => setEmissao(e.target.value)}
          />
        </label>
        <label>
          Previsão geral de entrega
          <Input
            type="date"
            aria-label="Previsão geral de entrega"
            value={dataGeral}
            min={emissao || undefined}
            disabled={enviando}
            onChange={(e) => setDataGeral(e.target.value)}
          />
          <span className="text-xs font-normal text-muted-foreground">
            Opcional. Itens sem data própria herdam esta previsão.
          </span>
        </label>
        <label className="sm:col-span-2">
          Condição de pagamento
          <Input
            aria-label="Condição de pagamento"
            value={condicaoPagamento}
            maxLength={LIMITE_CONDICAO}
            placeholder="Ex.: 30 dias, à vista, 30/60"
            disabled={enviando}
            onChange={(e) => setCondicaoPagamento(e.target.value)}
          />
          <span className="text-xs font-normal text-muted-foreground">
            Opcional, texto livre.
          </span>
        </label>
      </div>

      {filialPendente && (
        <AvisoTrocaFilial
          dados={dados}
          filialAtual={filial}
          filialNova={filialPendente}
          enviando={enviando}
          onConfirmar={confirmarTrocaFilial}
          onCancelar={cancelarTrocaFilial}
        />
      )}

      <fieldset className="grid gap-3 border-t pt-4">
        <legend className="sr-only">Produtos da ordem</legend>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-sm font-semibold">Produtos da ordem</h3>
          <span className="text-xs text-muted-foreground">
            Todos os itens vão para a mesma filial e o mesmo fornecedor.
          </span>
        </div>

        {semProdutos && (
          <p className="text-sm text-amber-700 dark:text-amber-400">
            Nenhum produto com posição de estoque nesta filial. Escolha outra
            filial ou cadastre o produto antes de simular a ordem.
          </p>
        )}

        <div className="grid gap-3">
          {linhas.map((linha, indice) => {
            const produto = dados.produtos.find((p) => p.id === linha.produto)
            const unidade = produto?.unidade?.toLowerCase() ?? ""
            const subtotal = subtotalLinha(
              linha.quantidade,
              linha.precoCompra
            )
            const aviso = avisoDaLinha(linha)
            const ocsAbertas =
              linha.produto && idsDisponiveis.has(linha.produto)
                ? ordensEmAberto({ produto: linha.produto, filial }, dados.ordens)
                : []
            const leituraPreco = lerDecimal(linha.precoCompra)
            const precoInvalido =
              tentou &&
              (Boolean(leituraPreco.erro) || !(linha.precoCompra ?? "").trim())
            const numero = indice + 1
            return (
              <div key={linha.chave} className="rounded-xl border p-3">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <strong className="text-sm">Item {numero}</strong>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    aria-label={"Remover item " + numero}
                    disabled={linhas.length <= 1 || enviando}
                    onClick={() => remover(linha.chave)}
                  >
                    <Trash2 />
                    Remover
                  </Button>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="sm:col-span-2">
                    Produto
                    <select
                      aria-label={"Produto do item " + numero}
                      value={linha.produto}
                      disabled={enviando}
                      onChange={(e) =>
                        mudarLinha(linha.chave, "produto", e.target.value)
                      }
                    >
                      <option value="">Selecione o produto</option>
                      {produtos.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.codigo} — {item.descricao} (
                          {item.unidade.toLowerCase()})
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Quantidade
                    {unidade && (
                      <span className="text-xs font-normal text-muted-foreground">
                        Unidade de compra: {unidade}
                      </span>
                    )}
                    <Input
                      aria-label={"Quantidade do item " + numero}
                      inputMode="decimal"
                      placeholder="Ex.: 10"
                      value={linha.quantidade}
                      disabled={enviando}
                      onChange={(e) =>
                        mudarLinha(linha.chave, "quantidade", e.target.value)
                      }
                    />
                  </label>
                  <label>
                    Preço unitário
                    <span className="text-xs font-normal text-muted-foreground">
                      R$ por {unidade || "unidade de compra"}. Obrigatório.
                    </span>
                    <Input
                      aria-label={"Preço unitário do item " + numero}
                      inputMode="decimal"
                      placeholder="Ex.: 12,50"
                      value={linha.precoCompra}
                      aria-invalid={precoInvalido || undefined}
                      disabled={enviando}
                      onChange={(e) =>
                        mudarLinha(linha.chave, "precoCompra", e.target.value)
                      }
                    />
                    {precoInvalido && (
                      <span className="text-xs font-normal text-destructive">
                        {leituraPreco.erro ?? "Informe o preço unitário."}
                      </span>
                    )}
                  </label>
                  <label>
                    Previsão do item (opcional)
                    <Input
                      type="date"
                      aria-label={"Previsão do item " + numero}
                      value={linha.data}
                      min={emissao || undefined}
                      disabled={enviando}
                      onChange={(e) =>
                        mudarLinha(linha.chave, "data", e.target.value)
                      }
                    />
                    <span className="text-xs font-normal text-muted-foreground">
                      Em branco herda a previsão geral. Pode ficar sem
                      previsão.
                    </span>
                  </label>
                  <div className="flex items-end justify-between gap-2 sm:col-span-2">
                    <span className="text-sm text-muted-foreground">
                      Subtotal do item
                    </span>
                    <strong className="text-sm">
                      {subtotal === null ? "—" : formatarMoeda(subtotal)}
                    </strong>
                  </div>
                </div>
                {ocsAbertas.length > 0 && (
                  <div
                    role="note"
                    className="mt-2 grid gap-2 rounded-lg border border-amber-600/40 bg-amber-500/10 px-3 py-2 text-xs"
                  >
                    <strong className="text-amber-800 dark:text-amber-300">
                      Este produto já tem ordem de compra em aberto nesta
                      filial:
                    </strong>
                    <ul className="grid gap-1.5">
                      {ocsAbertas.map((oc) => (
                        <li
                          key={oc.ordem}
                          className="flex flex-wrap items-center justify-between gap-2"
                        >
                          <span>
                            {textoOrdemEmAberto(oc, nomeFornecedor, dados.hoje)}
                          </span>
                          {abrirOrdem && (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={enviando}
                              onClick={() =>
                                setOrdemPendente({
                                  ordem: oc.ordem,
                                  numero: oc.numero,
                                })
                              }
                            >
                              Abrir OC {oc.numero}
                            </Button>
                          )}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {aviso && (
                  <p className="mt-2 text-sm text-amber-700 dark:text-amber-400">
                    {aviso}
                  </p>
                )}
              </div>
            )
          })}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!podeAdicionar}
            title={
              linhas.length >= LIMITE_ITENS_ORDEM
                ? "Limite de 100 itens por ordem"
                : linhas.length >= produtos.length
                  ? "Todos os produtos desta filial já estão na ordem"
                  : "Adicionar outra linha de produto"
            }
            onClick={adicionar}
          >
            <Plus />
            Adicionar produto
          </Button>
          <span className="text-xs text-muted-foreground">
            {linhas.length} de {LIMITE_ITENS_ORDEM} itens
          </span>
        </div>
      </fieldset>

      <div
        className="rounded-xl border bg-muted/40 px-3 py-2 text-sm"
        aria-live="polite"
      >
        <strong>{textoTotal}</strong>
        {!resumo.completo && resumo.comPreco > 0 && (
          <span className="mt-1 block text-xs text-muted-foreground">
            Só os itens com quantidade e preço válidos entram na soma.
          </span>
        )}
      </div>

      {ordemPendente && (
        <div
          role="alertdialog"
          aria-label="Confirmar abertura de ordem de compra"
          className="grid gap-3 rounded-xl border border-amber-600/40 bg-amber-500/10 px-3 py-3 text-sm"
        >
          <p>
            <strong>Abrir OC {ordemPendente.numero}?</strong> Abrir a ficha da
            ordem fecha este editor e descarta os dados preenchidos nesta nova
            ordem.
          </p>
          <div className="flex flex-wrap justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={enviando}
              onClick={() => setOrdemPendente(null)}
            >
              Continuar editando
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={enviando}
              onClick={() => {
                const alvo = ordemPendente.ordem
                setOrdemPendente(null)
                abrirOrdem?.(alvo)
              }}
            >
              Descartar e abrir OC {ordemPendente.numero}
            </Button>
          </div>
        </div>
      )}

      {erros.length > 0 && (
        <div
          role="alert"
          className="rounded-xl border border-destructive/40 bg-destructive/5 px-3 py-2 text-sm text-destructive"
        >
          <strong>Confira antes de salvar:</strong>
          <ul className="mt-1 list-disc pl-5">
            {erros.map((erro, i) => (
              <li key={i}>{erro}</li>
            ))}
          </ul>
        </div>
      )}

      <DialogFooter>
        <Button
          type="button"
          variant="outline"
          disabled={enviando}
          onClick={fechar}
        >
          Cancelar
        </Button>
        <Button
          type="submit"
          disabled={
            enviando ||
            semProdutos ||
            Boolean(filialPendente) ||
            Boolean(ordemPendente)
          }
        >
          {enviando ? "Salvando…" : "Criar ordem simulada"}
        </Button>
      </DialogFooter>
    </form>
  )
}
