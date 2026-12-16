"use client"

import { useRef, useState, type FormEvent } from "react"
import { FlaskConical, Lock, TriangleAlert } from "lucide-react"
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
import { quantidade, type Painel } from "./modelo"
import type { PropostaConversao } from "./conversao"
import {
  LIMITE_CONDICAO,
  estadoInicialConversao,
  gruposConversao,
  lerDecimal,
  ocsDaProposta,
  textoDecimal,
  validarConversao,
} from "./ordens-calculo"
import f from "./ficha.module.css"

const classesFormulario =
  "grid gap-4 [&_input]:rounded-lg [&_label]:grid [&_label]:gap-1.5 [&_label]:font-medium [&_select]:h-10 [&_select]:w-full [&_select]:min-w-0 [&_select]:rounded-lg [&_select]:border [&_select]:bg-background [&_select]:px-2"

export function ConversaoProposta({
  dados,
  proposta,
  fechar,
  salvar,
  abrirOrdem,
}: {
  dados: Painel
  proposta: PropostaConversao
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
      <DialogContent className="max-h-[92svh] overflow-y-auto rounded-2xl sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>
            Converter proposta aprovada em ordens de compra
          </DialogTitle>
          <DialogDescription>
            Simulação na demonstração: serão criadas ordens de compra
            simuladas, uma por fornecedor, sem alterar o ERP.
          </DialogDescription>
        </DialogHeader>
        <ConversaoConteudo
          dados={dados}
          proposta={proposta}
          fechar={fechar}
          salvar={salvar}
          abrirOrdem={abrirOrdem}
        />
      </DialogContent>
    </Dialog>
  )
}

export function ConversaoConteudo({
  dados,
  proposta,
  fechar,
  salvar,
  abrirOrdem,
}: {
  dados: Painel
  proposta: PropostaConversao
  fechar: () => void
  salvar: (comando: Record<string, unknown>) => Promise<void>
  abrirOrdem?: (ordem: string) => void
}) {
  const inicial = estadoInicialConversao(proposta, dados.hoje)
  const [emissao, setEmissao] = useState(inicial.emissao)
  const [dataGeral, setDataGeral] = useState(inicial.data)
  const [condicaoPagamento, setCondicaoPagamento] = useState(
    inicial.condicaoPagamento
  )
  const [linhas, setLinhas] = useState(inicial.linhas)
  const [erros, setErros] = useState<string[]>([])
  const [tentou, setTentou] = useState(false)
  const [enviando, setEnviando] = useState(false)
  const trava = useRef(false)

  const vinculadas = ocsDaProposta(dados.ordens, proposta.id)
  const filialNome =
    dados.filiais.find((item) => item.id === proposta.filial)?.nome ??
    proposta.filial
  const { grupos, problemas } = gruposConversao(proposta, dados)
  const totalOrdens = grupos.length
  const rotuloBotao =
    totalOrdens === 1
      ? "Converter em 1 ordem"
      : "Converter em " + totalOrdens + " ordens"

  function mudarLinha(
    produto: string,
    campo: "precoCompra" | "data",
    valor: string
  ) {
    setLinhas((atuais) => ({
      ...atuais,
      [produto]: {
        precoCompra: atuais[produto]?.precoCompra ?? "",
        data: atuais[produto]?.data ?? "",
        [campo]: valor,
      },
    }))
  }

  async function enviar(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (enviando || trava.current) return
    setTentou(true)
    const { comando, erros: encontrados } = validarConversao(
      dados,
      {
        proposta,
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
        error instanceof Error ? error.message : "Não foi possível converter.",
      ])
    } finally {
      trava.current = false
      setEnviando(false)
    }
  }

  if (vinculadas.length > 0) {
    return (
      <div className="grid gap-4">
        <div
          role="status"
          className="rounded-xl border border-emerald-600/30 bg-emerald-600/5 px-3 py-2 text-sm dark:border-emerald-400/30 dark:bg-emerald-400/10"
        >
          <strong>Proposta já convertida.</strong> Esta proposta aprovada já
          foi convertida em{" "}
          {vinculadas.length === 1
            ? "1 ordem de compra simulada"
            : vinculadas.length + " ordens de compra simuladas"}
          . Não é possível converter de novo.
        </div>
        <ul className="grid gap-2">
          {vinculadas.map((grupo) => {
            const base = grupo.base
            const fornecedor =
              dados.fornecedores.find(
                (item) => item.id === (base.fornecedor ?? "")
              )?.nome ?? "Fornecedor não informado"
            return (
              <li
                key={grupo.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 text-sm"
              >
                <span>
                  <strong>OC {grupo.numero}</strong> · {fornecedor} ·{" "}
                  {grupo.itens.length === 1
                    ? "1 item"
                    : grupo.itens.length + " itens"}
                </span>
                {abrirOrdem && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => abrirOrdem(grupo.id)}
                  >
                    Abrir OC {grupo.numero}
                  </Button>
                )}
              </li>
            )
          })}
        </ul>
        <p className="text-xs leading-relaxed text-muted-foreground">
          Para converter esta proposta novamente, restaure os exemplos da
          demonstração: as ordens simuladas são apagadas e a proposta é
          preservada.
        </p>
        <div className="flex justify-end">
          <Button type="button" variant="outline" onClick={fechar}>
            Fechar
          </Button>
        </div>
      </div>
    )
  }

  const problemasUnicos = [...new Set(problemas)]

  return (
    <form onSubmit={enviar} className={classesFormulario} noValidate>
      <div className={f.demo} role="note">
        <p>
          <FlaskConical size={15} aria-hidden="true" />
          <span>
            <strong>Simulação na demonstração.</strong> Serão criadas{" "}
            {totalOrdens === 1
              ? "1 ordem de compra simulada"
              : totalOrdens + " ordens de compra simuladas"}
            , uma por fornecedor, sem alterar o ERP. A proposta aprovada
            permanece registrada.
          </span>
        </p>
      </div>

      <p className="text-sm text-muted-foreground">
        <strong className="text-foreground">
          Proposta #{proposta.id.slice(0, 8)}
        </strong>{" "}
        · revisão {proposta.revisao} · {filialNome}
        {proposta.previsao ? " · previsão " + proposta.previsao.split("-").reverse().join("/") : ""}
      </p>

      {problemasUnicos.length > 0 && (
        <div
          role="alert"
          className="rounded-xl border border-destructive/40 bg-destructive/5 px-3 py-2 text-sm text-destructive"
        >
          <strong className="flex items-center gap-1.5">
            <TriangleAlert size={15} aria-hidden />
            Não é possível converter esta proposta agora:
          </strong>
          <ul className="mt-1 list-disc pl-5">
            {problemasUnicos.map((problema) => (
              <li key={problema}>{problema}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        <div
          data-travado="filial"
          className="grid gap-1 rounded-lg border bg-muted/30 px-3 py-2 text-sm sm:col-span-2"
        >
          <span className="text-xs font-medium text-muted-foreground">
            Filial (travada pela proposta)
          </span>
          <span className="inline-flex items-center gap-1.5 font-medium">
            <Lock size={14} aria-hidden /> {filialNome}
          </span>
          <span className="text-xs text-muted-foreground">
            As ordens simuladas saem nesta filial; a conversão não permite
            trocá-la nem envia filial do navegador.
          </span>
        </div>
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
            Sugerida da proposta aprovada quando válida. Ajuste ou apague para
            registrar a previsão como desconhecida; itens sem data própria
            herdam esta previsão.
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
            Opcional, texto livre. Vale para todas as ordens geradas.
          </span>
        </label>
      </div>

      <div className="grid gap-3">
        {grupos.map((grupo) => (
          <section
            key={grupo.chave}
            aria-label={"Fornecedor " + grupo.fornecedorNome}
            className="overflow-hidden rounded-xl border"
          >
            <header className="flex flex-wrap items-center justify-between gap-2 border-b bg-muted/40 px-3 py-2">
              <div>
                <h3 className="text-sm font-semibold">
                  {grupo.fornecedorNome}
                </h3>
                <p className="text-xs text-muted-foreground">
                  {grupo.itens.length === 1
                    ? "1 item"
                    : grupo.itens.length + " itens"}{" "}
                  · 1 ordem de compra simulada para este fornecedor
                </p>
              </div>
              <span className="rounded-full border px-2 py-0.5 text-xs font-medium text-muted-foreground">
                OC simulada
              </span>
            </header>
            <ul className="divide-y">
              {grupo.itens.map((item) => {
                const linha = linhas[item.produto] ?? {
                  precoCompra: "",
                  data: "",
                }
                const unidade = item.unidade?.toLowerCase() ?? ""
                const leituraPreco = lerDecimal(linha.precoCompra)
                const precoInvalido =
                  item.precoCompra === null &&
                  tentou &&
                  (Boolean(leituraPreco.erro) || !linha.precoCompra.trim())
                return (
                  <li
                    key={item.produto}
                    className="grid gap-3 p-3 sm:grid-cols-2"
                  >
                    <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 sm:col-span-2">
                      <div className="min-w-0">
                        <strong className="text-sm">{item.descricao}</strong>
                        <small className="block text-xs text-muted-foreground">
                          Cód. {item.codigo}
                          {item.unidade ? " · " + item.unidade : ""}
                        </small>
                      </div>
                      <span className="inline-flex flex-wrap items-center gap-1.5 text-sm font-semibold">
                        <Lock size={13} aria-hidden />
                        {quantidade(item.quantidade, item.unidade)}
                        <small className="font-normal text-muted-foreground">
                          quantidade aprovada travada
                        </small>
                      </span>
                    </div>
                    {item.precoCompra !== null ? (
                      <label>
                        Preço negociado aprovado (travado)
                        <span className="text-xs font-normal text-muted-foreground">
                          R$ por {unidade || "unidade de compra"}. Valor
                          aprovado na proposta; entra na ordem sem alteração.
                        </span>
                        <Input
                          aria-label={"Preço unitário de " + item.descricao}
                          inputMode="decimal"
                          readOnly
                          aria-readonly="true"
                          data-travado="preco"
                          value={textoDecimal(item.precoCompra)}
                        />
                        <span className="inline-flex items-center gap-1 text-xs font-normal text-muted-foreground">
                          <Lock size={12} aria-hidden /> Preço aprovado travado
                        </span>
                      </label>
                    ) : (
                      <label>
                        Preço unitário
                        <span className="text-xs font-normal text-muted-foreground">
                          R$ por {unidade || "unidade de compra"}. Obrigatório
                          para converter proposta sem preço aprovado.
                        </span>
                        <Input
                          aria-label={"Preço unitário de " + item.descricao}
                          inputMode="decimal"
                          placeholder="Ex.: 12,50"
                          value={linha.precoCompra}
                          aria-invalid={precoInvalido || undefined}
                          disabled={enviando}
                          onChange={(e) =>
                            mudarLinha(
                              item.produto,
                              "precoCompra",
                              e.target.value
                            )
                          }
                        />
                        {precoInvalido && (
                          <span className="text-xs font-normal text-destructive">
                            {leituraPreco.erro ?? "Informe o preço unitário."}
                          </span>
                        )}
                      </label>
                    )}
                    <label>
                      Previsão do item (opcional)
                      <Input
                        type="date"
                        aria-label={"Previsão de " + item.descricao}
                        value={linha.data}
                        min={emissao || undefined}
                        disabled={enviando}
                        onChange={(e) =>
                          mudarLinha(item.produto, "data", e.target.value)
                        }
                      />
                      <span className="text-xs font-normal text-muted-foreground">
                        Em branco herda a previsão geral.
                      </span>
                    </label>
                  </li>
                )
              })}
            </ul>
          </section>
        ))}
      </div>

      <p className="text-xs leading-relaxed text-muted-foreground">
        As quantidades aprovadas estão travadas e não podem ser alteradas
        nesta conversão. Serão criadas {totalOrdens === 1 ? "1 ordem" : totalOrdens + " ordens"}{" "}
        de compra simuladas, uma por fornecedor. A proposta fica vinculada às
        ordens geradas e não pode ser convertida duas vezes.
      </p>

      {erros.length > 0 && (
        <div
          role="alert"
          className="rounded-xl border border-destructive/40 bg-destructive/5 px-3 py-2 text-sm text-destructive"
        >
          <strong>Confira antes de converter:</strong>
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
          disabled={enviando || problemasUnicos.length > 0}
        >
          {enviando ? "Convertendo…" : rotuloBotao}
        </Button>
      </DialogFooter>
    </form>
  )
}
