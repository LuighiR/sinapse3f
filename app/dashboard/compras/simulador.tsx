import { useState, type FormEvent } from "react"
import { FlaskConical } from "lucide-react"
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
import { dataBR, quantidade, type Dialogo, type Painel } from "./modelo"
import { ConversaoProposta } from "./conversao-proposta"
import { OrdemEditor } from "./ordem-editor"
import { comandoRecebimento, lerRecebimento } from "./ordens-calculo"
import f from "./ficha.module.css"

// A restauração explícita apaga também as ordens de compra simuladas e os
// vínculos com propostas; as propostas internas são preservadas e podem ser
// convertidas novamente depois. O aviso aparece no próprio diálogo.
export const AVISO_RESTAURACAO =
  "Todos os produtos, saldos e pedidos desta demonstração serão substituídos pelos exemplos iniciais para todos os participantes. As ordens de compra simuladas e os vínculos delas com propostas são apagados; as propostas internas são preservadas e uma proposta aprovada poderá ser convertida novamente. Um rascunho com produto que mudar de código precisará de nova simulação."

type DialogoSimples = Exclude<
  Dialogo,
  { tipo: "ordem" } | { tipo: "converterProposta" }
>

const titulos: Record<DialogoSimples["tipo"], string> = {
  produto: "Adicionar produto",
  estoque: "Ajustar estoque",
  previsao: "Alterar previsão",
  receber: "Simular recebimento",
  restaurar: "Restaurar exemplos",
}

const acoes: Record<DialogoSimples["tipo"], string> = {
  produto: "Adicionar produto",
  estoque: "Salvar estoque",
  previsao: "Salvar previsão",
  receber: "Confirmar recebimento",
  restaurar: "Restaurar exemplos",
}

// O consumo chega como média calculada. Seis casas removem o ruído do cálculo.
function campo(valor?: number | null) {
  return valor == null ? "" : String(Number(valor.toFixed(6)))
}

export function Simulador({
  dados,
  dialogo,
  fechar,
  salvar,
  abrirOrdem,
}: {
  dados: Painel
  dialogo: Dialogo
  fechar: () => void
  salvar: (comando: Record<string, unknown>) => Promise<void>
  abrirOrdem?: (ordem: string) => void
}) {
  // Sem hooks aqui: cada tipo de diálogo monta o próprio conteúdo.
  if (dialogo.tipo === "ordem")
    return (
      <OrdemEditor
        dados={dados}
        dialogo={dialogo}
        fechar={fechar}
        salvar={salvar}
        abrirOrdem={abrirOrdem}
      />
    )
  if (dialogo.tipo === "converterProposta")
    return (
      <ConversaoProposta
        dados={dados}
        proposta={dialogo.proposta}
        fechar={fechar}
        salvar={salvar}
        abrirOrdem={abrirOrdem}
      />
    )
  return (
    <SimuladorSimples
      dados={dados}
      dialogo={dialogo}
      fechar={fechar}
      salvar={salvar}
    />
  )
}

function SimuladorSimples({
  dados,
  dialogo,
  fechar,
  salvar,
}: {
  dados: Painel
  dialogo: DialogoSimples
  fechar: () => void
  salvar: (comando: Record<string, unknown>) => Promise<void>
}) {
  const posicao = "posicao" in dialogo ? dialogo.posicao : undefined
  const [filial, setFilial] = useState(
    ("filial" in dialogo ? dialogo.filial : "") ||
      posicao?.filial ||
      dados.filiais[0]?.id
  )
  const [erro, setErro] = useState("")
  const [enviando, setEnviando] = useState(false)
  const { tipo } = dialogo
  const analise = tipo === "estoque" ? dialogo.posicao.analise : undefined
  const vendas = {
    consumo30: campo(analise?.consumo30),
    consumo7: campo(analise?.media7 == null ? null : analise.media7 * 7),
    prazoMedio: campo(analise?.prazoMedio),
  }
  const produtoDaEntrega =
    "item" in dialogo
      ? dados.produtos.find((p) => p.id === dialogo.item.produto)
      : undefined
  const produto =
    tipo === "estoque"
      ? dados.produtos.find((p) => p.id === dialogo.posicao.produto)
      : produtoDaEntrega

  async function enviar(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const valores = new FormData(event.currentTarget)
    const comando: Record<string, unknown> = { tipo }
    if (tipo === "produto" || tipo === "estoque") {
      const minimo = Number(valores.get("minimo"))
      const maximo = valores.get("maximo")
        ? Number(valores.get("maximo"))
        : null
      if (maximo !== null && maximo < minimo)
        return setErro("O máximo precisa ser igual ou superior ao mínimo.")
      const consumo30 = String(valores.get("consumo30"))
      const consumo7 = String(valores.get("consumo7"))
      if (consumo30 && consumo7 && Number(consumo7) > Number(consumo30))
        return setErro("As vendas de 7 dias não podem superar as de 30 dias.")
      // Vazio é desconhecido. No ajuste, o campo intocado é omitido e preservado.
      for (const [nome, anterior] of Object.entries(vendas)) {
        const valor = String(valores.get(nome))
        if (tipo === "produto" || valor !== anterior)
          comando[nome] = valor === "" ? null : Number(valor)
      }
      Object.assign(comando, {
        filial,
        saldo: Number(valores.get("saldo")),
        minimo,
        maximo,
      })
      if (tipo === "produto") {
        Object.assign(comando, {
          codigo: valores.get("codigo"),
          descricao: valores.get("descricao"),
          unidade: valores.get("unidade"),
        })
      } else comando.produto = dialogo.posicao.produto
    }
    if (tipo === "previsao") {
      comando.entrega = dialogo.entrega.id
      comando.data = valores.get("data") || null
    }
    if (tipo === "receber") {
      const leitura = lerRecebimento(
        String(valores.get("quantidade") ?? ""),
        dialogo.entrega.quantidade
      )
      if (leitura.erro) return setErro(leitura.erro)
      Object.assign(
        comando,
        comandoRecebimento(dialogo.entrega.id, leitura.quantidade)
      )
    }
    setEnviando(true)
    setErro("")
    try {
      await salvar(comando)
    } catch (error) {
      setErro(
        error instanceof Error ? error.message : "Não foi possível salvar."
      )
    } finally {
      setEnviando(false)
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(aberto) => {
        if (!aberto && !enviando) fechar()
      }}
    >
      <DialogContent
        className="max-h-[90svh] overflow-y-auto rounded-2xl sm:max-w-lg"
        showCloseButton={!enviando}
      >
        <DialogHeader>
          <DialogTitle>{titulos[tipo]}</DialogTitle>
          <DialogDescription>
            {tipo === "restaurar"
              ? AVISO_RESTAURACAO
              : tipo === "estoque"
                ? (produto?.descricao ?? "Produto") +
                  " · " +
                  dados.filiais.find((f) => f.id === filial)?.nome
                : tipo === "receber" || tipo === "previsao"
                  ? "OC " +
                    dialogo.item.numero +
                    " · " +
                    (produtoDaEntrega?.descricao ?? "Produto")
                  : "Os dados ficam no banco local da demonstração."}
          </DialogDescription>
        </DialogHeader>
        <div className={f.demo} role="note">
          <p>
            <FlaskConical size={15} aria-hidden="true" />
            <span>
              <strong>Simulação do ERP na demonstração.</strong> Não cria
              proposta interna e não altera o ERP real.
              {tipo !== "restaurar" &&
                " A criação de ordens de compra fica na aba Ordens de compra."}
            </span>
          </p>
        </div>
        <form
          onSubmit={enviar}
          className="grid gap-4 [&_input]:rounded-lg [&_label]:grid [&_label]:gap-1.5 [&_label]:font-medium [&_select]:h-10 [&_select]:w-full [&_select]:min-w-0 [&_select]:rounded-lg [&_select]:border [&_select]:bg-background [&_select]:px-2"
        >
          {tipo === "produto" && (
            <label>
              Filial de destino
              <select
                value={filial}
                onChange={(e) => setFilial(e.target.value)}
                required
              >
                {dados.filiais.map((f) => (
                  <option value={f.id} key={f.id}>
                    {f.nome}
                  </option>
                ))}
              </select>
            </label>
          )}
          {tipo === "produto" && (
            <>
              <label>
                Descrição
                <Input
                  name="descricao"
                  required
                  maxLength={120}
                  placeholder="Ex. Tubo galvanizado 6 m"
                />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label>
                  Código
                  <Input name="codigo" required maxLength={40} />
                </label>
                <label>
                  Unidade
                  <select name="unidade">
                    {["UN", "KG", "M", "CT", "CX"].map((u) => (
                      <option key={u}>{u}</option>
                    ))}
                  </select>
                </label>
              </div>
            </>
          )}
          {(tipo === "estoque" || tipo === "produto") && (
            <div className="grid grid-cols-3 gap-3">
              <label>
                Disponível
                <Input
                  name="saldo"
                  required
                  type="number"
                  min="0"
                  step="0.000001"
                  defaultValue={
                    posicao?.saldo == null ? "" : Number(posicao.saldo)
                  }
                />
              </label>
              <label>
                Mínimo
                <Input
                  name="minimo"
                  required
                  type="number"
                  min="0"
                  step="0.000001"
                  defaultValue={
                    posicao?.minimo == null ? "" : Number(posicao.minimo)
                  }
                />
              </label>
              <label>
                Máximo
                <Input
                  name="maximo"
                  type="number"
                  min="0"
                  step="0.000001"
                  defaultValue={
                    posicao?.maximo == null ? "" : Number(posicao.maximo)
                  }
                />
              </label>
            </div>
          )}
          {(tipo === "estoque" || tipo === "produto") && (
            <fieldset className="grid gap-3 border-t pt-4">
              <legend className="sr-only">Vendas e prazo</legend>
              <div className="grid grid-cols-2 items-end gap-3 sm:grid-cols-3">
                {(
                  [
                    ["consumo30", "Vendas em 30 dias"],
                    ["consumo7", "Vendas em 7 dias"],
                    ["prazoMedio", "Prazo médio (dias)"],
                  ] as const
                ).map(([nome, titulo]) => (
                  <label key={nome}>
                    {titulo}
                    <Input
                      name={nome}
                      type="number"
                      min="0"
                      max={nome === "prazoMedio" ? 3650 : 999999999}
                      step="0.000001"
                      placeholder="Desconhecido"
                      aria-describedby="ajuda-vendas"
                      defaultValue={vendas[nome]}
                    />
                  </label>
                ))}
              </div>
              <p id="ajuda-vendas" className="text-sm text-muted-foreground">
                Opcional. Use a unidade de estoque. Deixe em branco o que não
                souber. Zero indica que não houve venda.
                {tipo === "estoque" &&
                  " Alterar as vendas muda as vendas simuladas e a projeção, mas mantém os saldos passados."}
              </p>
            </fieldset>
          )}
          {tipo === "previsao" && (
            <label>
              Previsão de entrega (opcional)
              <Input
                type="date"
                name="data"
                defaultValue={dialogo.entrega.data ?? ""}
              />
            </label>
          )}
          {tipo === "receber" && (
            <>
              <p>
                Receber{" "}
                {quantidade(
                  dialogo.entrega.quantidade,
                  dialogo.item.unidadeCompra
                )}{" "}
                de OC {dialogo.item.numero} no estoque de{" "}
                {dados.filiais.find((f) => f.id === dialogo.item.filial)?.nome}.
                Previsão atual: {dataBR(dialogo.entrega.data)}.
              </p>
              <label>
                Quantidade recebida (opcional)
                <Input
                  name="quantidade"
                  inputMode="decimal"
                  placeholder={
                    "Tudo: " +
                    quantidade(
                      dialogo.entrega.quantidade,
                      dialogo.item.unidadeCompra
                    )
                  }
                />
                <span className="text-xs font-normal text-muted-foreground">
                  Deixe em branco para receber a parcela inteira. Se informar
                  menos, o restante continua pendente com a mesma previsão e o
                  estoque recebe só o que chegou.
                </span>
              </label>
            </>
          )}
          {erro && (
            <p role="alert" className="text-destructive">
              {erro}
            </p>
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
              variant={tipo === "restaurar" ? "destructive" : "default"}
              disabled={enviando}
            >
              {enviando ? "Salvando…" : acoes[tipo]}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
