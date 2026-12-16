import { useState, type ReactNode } from "react"
import {
  AlertTriangle,
  CalendarDays,
  FlaskConical,
  PackageCheck,
  Pencil,
  Plus,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import {
  cobertura,
  dataBR,
  media,
  naPrevisao,
  percentual,
  porId,
  quantidade,
  type Dialogo,
  type Ordem,
  type Painel,
  type Posicao,
} from "./modelo"
import {
  agruparOrdens,
  formatarMoeda,
  resumoValoresOrdem,
  subtotalOrdem,
  textoResumoValoresOrdem,
} from "./ordens-calculo"
import { AnaliseItem } from "./relatorios"
import f from "./ficha.module.css"

export type Detalhe = { produto: string; filial?: string } | { ordem: string }

const estados: Record<Posicao["estoque"], string> = {
  baixo: "Abaixo do mínimo",
  normal: "Normal",
  encomenda: "Sob encomenda",
  indeterminado: "Dados incompletos",
}

function tomDe(risco: string) {
  if (risco === "zerado" || risco === "urgente") return "falta"
  if (risco === "mes") return "atraso"
  return risco === "estavel" ? "normal" : "neutro"
}

// Situações chegam do ERP em minúsculas. Só a primeira letra muda.
function rotulo(texto: string | null, padrao: string) {
  return texto ? texto.charAt(0).toUpperCase() + texto.slice(1) : padrao
}

function avisos(p: Posicao, unidade: string) {
  const a = p.analise
  const textos: string[] = []
  if (a.novaFalta)
    textos.push("Ficou abaixo do mínimo no último fechamento diário.")
  if (a.chegaTarde)
    textos.push(
      a.risco === "zerado"
        ? "Já está sem saldo e a compra ainda não chegou."
        : "O saldo pode acabar antes ou no dia de uma entrega prevista."
    )
  if (a.evitada)
    textos.push("A compra a caminho evita a falta nos próximos 30 dias.")
  if (naPrevisao(p, "insuficiente"))
    textos.push(
      "O pedido não cobre a reposição. Faltam " +
        quantidade(a.sugestao, unidade) +
        "."
    )
  if (a.incompleta)
    textos.push(
      "Previsão parcial. Há entrega vencida, sem data ou com dados a conferir."
    )
  if (a.acelerado && a.variacao !== null)
    textos.push(
      "Última semana " +
        percentual(a.variacao) +
        " em relação às 8 semanas anteriores."
    )
  if (a.giroLento)
    textos.push("Giro lento. O mínimo passa de 6 meses de vendas.")
  if (a.semMaximo && p.estocado)
    textos.push("Sem máximo válido. A sugestão usa o mínimo como alvo.")
  return textos
}

export function Previsao({
  posicao,
  unidade,
}: {
  posicao: Posicao
  unidade: string
}) {
  const a = posicao.analise
  const numero = (valor: number | null) =>
    valor === null ? "Sem dado" : quantidade(valor, unidade)
  const textos = avisos(posicao, unidade)
  return (
    <div className={f.previsao}>
      <dl className={f.medidas}>
        {[
          [
            "Vendas em 30 dias",
            numero(a.consumo30),
            media(a.mediaDia, unidade),
          ],
          [
            "Última semana",
            media(a.media7, unidade),
            a.variacao === null
              ? "Sem comparação"
              : percentual(a.variacao) + " sobre 8 semanas",
          ],
          ["Saldo atual dura", cobertura(a, a.cobertura), "Sem contar compras"],
          [
            "Falta com as compras",
            cobertura(a, a.dias),
            [
              a.dataRuptura && dataBR(a.dataRuptura),
              a.acelerado &&
                a.diasSemana !== null &&
                cobertura(a, a.diasSemana).toLowerCase() +
                  " no ritmo da semana",
            ]
              .filter(Boolean)
              .join(", "),
          ],
          ["A caminho", numero(a.aCaminho), ""],
          ["Sugestão de compra", numero(a.sugestao), ""],
          [
            "Excesso com as compras",
            a.semMaximo ? "Sem máximo" : numero(a.excesso),
            "",
          ],
          [
            "Pedir até (estimativa)",
            a.pedirAte ? dataBR(a.pedirAte) : "Sem dado",
            a.prazoMedio === null
              ? "Prazo desconhecido"
              : "Prazo médio de " +
                quantidade(Math.round(a.prazoMedio * 10) / 10, "dias") +
                ", sem margem",
          ],
        ].map(([label, valor, apoio]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>
              {valor}
              {apoio && <small>{apoio}</small>}
            </dd>
          </div>
        ))}
      </dl>
      {textos.length > 0 && (
        <ul className={f.avisos}>
          {textos.map((texto) => (
            <li key={texto}>
              <AlertTriangle size={14} aria-hidden="true" />
              {texto}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function Demonstracao({ children }: { children: ReactNode }) {
  return (
    <div className={f.demo}>
      <p>
        <FlaskConical size={15} aria-hidden="true" />
        <span>
          <strong>Simulação do ERP na demonstração.</strong> Altera só os
          exemplos locais. Não cria proposta interna.
        </span>
      </p>
      <div className={f.botoes}>{children}</div>
    </div>
  )
}

function Posicionamento({
  posicao: p,
  unidade,
  dados,
  abrir,
}: {
  posicao: Posicao
  unidade: string
  dados: Painel
  abrir: (dialogo: Dialogo) => void
}) {
  const a = p.analise
  const numero = (valor: number | null) =>
    valor === null ? "Sem dado" : quantidade(valor, unidade)
  const nome = dados.filiais.find((fl) => fl.id === p.filial)?.nome
  return (
    <section className={f.posicao} aria-label={"Estoque em " + nome}>
      <header>
        <h3>{nome}</h3>
        <span
          className={f.estado}
          data-tom={p.estoque === "baixo" ? "falta" : "neutro"}
        >
          {estados[p.estoque]}
        </span>
        <p>
          {p.atualizado && Number.isFinite(Date.parse(p.atualizado))
            ? "Saldo atualizado em " +
              new Date(p.atualizado).toLocaleString("pt-BR", {
                timeZone: "America/Sao_Paulo",
                dateStyle: "short",
                timeStyle: "short",
              }) +
              " (Brasília)"
            : "Horário de atualização do saldo indisponível"}
        </p>
      </header>
      <dl className={f.medidas}>
        {[
          ["Disponível", quantidade(p.saldo, unidade)],
          ["Reservado", quantidade(p.reservado, unidade)],
          ["Mínimo", quantidade(p.minimo, unidade)],
          ["Máximo", quantidade(p.maximo, unidade)],
          ["Vendas em 30 dias", numero(a.consumo30)],
          ["Cobertura", cobertura(a, a.cobertura)],
          ["A caminho", numero(a.aCaminho)],
          [
            "Sugestão",
            numero(a.sugestao),
            naPrevisao(p, "insuficiente")
              ? "Pedido insuficiente"
              : naPrevisao(p, "excesso")
                ? "Excesso de " + numero(a.excesso)
                : "",
          ],
        ].map(([label, valor, apoio]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>
              {valor}
              {apoio && <small>{apoio}</small>}
            </dd>
          </div>
        ))}
      </dl>
      {dados.editavel && (
        <Demonstracao>
          <Button
            variant="outline"
            size="sm"
            onClick={() => abrir({ tipo: "estoque", posicao: p })}
          >
            <Pencil />
            Ajustar estoque
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() =>
              abrir({ tipo: "ordem", posicao: p, filial: p.filial })
            }
          >
            <Plus />
            Simular ordem
          </Button>
        </Demonstracao>
      )}
    </section>
  )
}

function Estoque({
  posicoes,
  inicial,
  ...comum
}: {
  posicoes: Posicao[]
  inicial: string
  unidade: string
  dados: Painel
  abrir: (dialogo: Dialogo) => void
}) {
  const [filial, setFilial] = useState(inicial)
  const atual = posicoes.find((p) => p.filial === filial) ?? posicoes[0]
  const filiais = porId(comum.dados.filiais)
  const { unidade } = comum
  if (!atual)
    return (
      <p className={f.vazio}>Sem posição de estoque cadastrada.</p>
    )
  return (
    <>
      {posicoes.length > 1 && (
        <section className={f.secao}>
          <h3>Comparar filiais</h3>
          <p className={f.apoio}>
            Escolha uma filial para ver a posição e a análise completas.
          </p>
          <div className={f.filiais} role="group" aria-label="Filial em análise">
            <div className={f.linhaFilial} data-cabecalho aria-hidden="true">
              <span>Filial</span>
              <span>Disponível</span>
              <span data-extra>Mín. e máx.</span>
              <span data-extra>A caminho</span>
              <span>Até a falta</span>
            </div>
            {posicoes.map((p) => {
              const a = p.analise
              return (
                <button
                  key={p.filial}
                  type="button"
                  aria-pressed={p === atual}
                  className={f.linhaFilial}
                  onClick={() => setFilial(p.filial)}
                >
                  <span className={f.nomeFilial}>
                    <strong>{filiais.get(p.filial)?.nome}</strong>
                    <small>{estados[p.estoque]}</small>
                  </span>
                  <span>{quantidade(p.saldo, unidade)}</span>
                  <span data-extra>
                    {quantidade(p.minimo)} a {quantidade(p.maximo)}
                  </span>
                  <span data-extra>
                    {a.aCaminho === null ? "A confirmar" : quantidade(a.aCaminho, unidade)}
                  </span>
                  <span data-tom={tomDe(a.risco)}>
                    <strong>{cobertura(a, a.dias)}</strong>
                    {a.dataRuptura && a.risco !== "zerado" && (
                      <small>{dataBR(a.dataRuptura)}</small>
                    )}
                  </span>
                </button>
              )
            })}
          </div>
        </section>
      )}
      <Posicionamento posicao={atual} {...comum} />
      <AnaliseItem key={atual.filial} posicao={atual} dados={comum.dados} />
    </>
  )
}

function precoUnitario(item: Ordem) {
  if (item.precoCompra == null || item.precoCompra === "") return null
  const valor = Number(item.precoCompra)
  return Number.isFinite(valor) && valor > 0 ? valor : null
}

function textoPrecoUnitario(item: Ordem) {
  const preco = precoUnitario(item)
  if (preco === null) return "Preço não informado"
  const unidade = item.unidadeCompra
    ? " / " + item.unidadeCompra.toLowerCase()
    : ""
  return formatarMoeda(preco) + unidade
}

function textoSubtotal(item: Ordem) {
  const subtotal = subtotalOrdem(item)
  return subtotal === null ? "—" : formatarMoeda(subtotal)
}

function EntregasDoItem({
  item,
  dados,
  abrir,
}: {
  item: Ordem
  dados: Painel
  abrir: (dialogo: Dialogo) => void
}) {
  if (!item.entregas.length) {
    return item.estado === "aberto" ? (
      <p className={f.apoio}>Sem previsão registrada</p>
    ) : null
  }
  return (
    <ul className={f.entregas} aria-label="Entregas">
      {item.entregas.map((entrega) => {
        const pendente =
          item.estado === "aberto" && entrega.situacao === "pendente"
        const atrasada =
          pendente && entrega.data && entrega.data < dados.hoje
        const recebidaEm = entrega.recebidaEm ?? null
        return (
          <li key={entrega.id}>
            <span className={f.qtd}>
              {quantidade(entrega.quantidade, item.unidadeCompra)}
            </span>
            <time dateTime={entrega.data ?? undefined}>
              {dataBR(entrega.data)}
            </time>
            <span
              className={f.estado}
              data-tom={
                atrasada
                  ? "falta"
                  : pendente
                    ? "comprado"
                    : "neutro"
              }
            >
              {atrasada
                ? "Atrasada"
                : rotulo(entrega.situacao, "Situação desconhecida")}
            </span>
            {recebidaEm && (
              <small className="text-muted-foreground">
                Recebida em {dataBR(recebidaEm)}
              </small>
            )}
            {pendente && dados.editavel && (
              <span className={f.botoes}>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => abrir({ tipo: "previsao", item, entrega })}
                >
                  <CalendarDays />
                  Alterar previsão
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => abrir({ tipo: "receber", item, entrega })}
                >
                  <PackageCheck />
                  Receber parcela
                </Button>
              </span>
            )}
          </li>
        )
      })}
    </ul>
  )
}

function ArtigoProduto({
  item,
  dados,
  abrir,
}: {
  item: Ordem
  dados: Painel
  abrir: (dialogo: Dialogo) => void
}) {
  const filiais = porId(dados.filiais)
  const fornecedores = porId(dados.fornecedores)
  const nomeFornecedor =
    fornecedores.get(item.fornecedor ?? "")?.nome ?? "Fornecedor não informado"
  return (
    <article className={f.ordem}>
      <header>
        <strong>OC {item.numero}</strong>
        <span className={f.estado} data-tom={item.estado === "aberto" ? "comprado" : "neutro"}>
          {rotulo(item.situacao ?? item.situacaoOrdem, "Situação desconhecida")}
        </span>
        <p>
          {[
            nomeFornecedor,
            filiais.get(item.filial)?.nome,
            item.comprada
              ? "comprada em " + dataBR(item.comprada)
              : "data da compra não informada",
          ]
            .filter(Boolean)
            .join(", ")}
        </p>
      </header>
      <dl className={f.quantidades}>
        {[
          ["Pedido", item.pedida],
          ["Recebido", item.recebida],
          ["Pendente", item.pendente],
        ].map(([label, valor]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{quantidade(valor, item.unidadeCompra)}</dd>
          </div>
        ))}
      </dl>
      {precoUnitario(item) !== null && (
        <p className={f.apoio}>
          Preço unitário: {textoPrecoUnitario(item)} · Subtotal:{" "}
          {textoSubtotal(item)}
        </p>
      )}
      <EntregasDoItem item={item} dados={dados} abrir={abrir} />
    </article>
  )
}

function ArtigoOrdem({
  item,
  dados,
  abrir,
}: {
  item: Ordem
  dados: Painel
  abrir: (dialogo: Dialogo) => void
}) {
  const produtos = porId(dados.produtos)
  const produto = produtos.get(item.produto)
  const detalhesProduto = [
    produto?.codigo ? "Cód. " + produto.codigo : "",
    produto?.unidade ? "Unidade de estoque: " + produto.unidade.toLowerCase() : "",
  ]
    .filter(Boolean)
    .join(" · ")
  return (
    <article className={f.ordem}>
      <header>
        <strong>{produto?.descricao ?? "Produto não encontrado"}</strong>
        <span className={f.estado} data-tom={item.estado === "aberto" ? "comprado" : "neutro"}>
          {rotulo(item.situacao ?? item.situacaoOrdem, "Situação desconhecida")}
        </span>
        {detalhesProduto && <p>{detalhesProduto}</p>}
      </header>
      <dl className={f.quantidades}>
        {[
          ["Pedido", item.pedida],
          ["Recebido", item.recebida],
          ["Pendente", item.pendente],
        ].map(([label, valor]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{quantidade(valor, item.unidadeCompra)}</dd>
          </div>
        ))}
      </dl>
      <dl className="grid grid-cols-2 gap-2 text-sm">
        <div>
          <dt className="text-xs text-muted-foreground">Preço unitário</dt>
          <dd className="font-semibold">{textoPrecoUnitario(item)}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Subtotal</dt>
          <dd className="font-semibold">{textoSubtotal(item)}</dd>
        </div>
      </dl>
      <EntregasDoItem item={item} dados={dados} abrir={abrir} />
    </article>
  )
}

export function DetalhesConteudo({
  dados,
  detalhe,
  abrir,
}: {
  dados: Painel
  detalhe: Detalhe
  fechar: () => void
  abrir: (dialogo: Dialogo) => void
}) {
  const filiais = porId(dados.filiais)
  const produtos = porId(dados.produtos)
  const fornecedores = porId(dados.fornecedores)
  const produto = "produto" in detalhe ? produtos.get(detalhe.produto) : null
  const itens = dados.ordens.filter((item) =>
    "produto" in detalhe
      ? item.produto === detalhe.produto
      : item.ordem === detalhe.ordem
  )
  const saldos = dados.estoque.filter((p) => p.produto === produto?.id)
  const clicada = "filial" in detalhe ? detalhe.filial : ""
  // Sem filial escolhida, a ficha começa pela posição que falta primeiro.
  const inicial =
    clicada ||
    [...saldos].sort(
      (a, b) =>
        (a.analise.dias ?? Number.MAX_VALUE) -
        (b.analise.dias ?? Number.MAX_VALUE)
    )[0]?.filial ||
    ""

  if ("ordem" in detalhe) {
    const grupo = agruparOrdens(itens)[0]
    if (!grupo)
      return (
        <div className={f.ficha}>
          <p className={f.vazio}>Registro indisponível.</p>
        </div>
      )
    const base = grupo.base
    const itensGrupo = grupo.itens
    const nomeFornecedor =
      fornecedores.get(base.fornecedor ?? "")?.nome ??
      "Fornecedor não informado"
    const nomeFilial = filiais.get(base.filial)?.nome ?? "Filial não informada"
    const dataEmissao = base.emissao ?? base.comprada
    const condicao = base.condicaoPagamento?.trim() || "Não informada"
    const previsaoGeral = base.previsaoGeral
      ? dataBR(base.previsaoGeral)
      : "Não informada"
    const resumo = resumoValoresOrdem(itensGrupo)
    const temPendente = itensGrupo.some(
      (i) =>
        i.estado === "aberto" &&
        i.entregas.some((e) => e.situacao === "pendente")
    )
    const proposta = base.propostaId
      ? "Proposta #" + base.propostaId.slice(0, 8)
      : null
    const fatos: [string, string, string?][] = [
      ["Fornecedor", nomeFornecedor],
      ["Filial", nomeFilial],
      ["Emissão", dataEmissao ? dataBR(dataEmissao) : "Não informada"],
      ["Condição de pagamento", condicao],
      ["Previsão geral", previsaoGeral],
    ]
    if (proposta)
      fatos.push([
        "Proposta",
        proposta,
        "Convertida de proposta aprovada (simulação)",
      ])
    fatos.push(["Valor", textoResumoValoresOrdem(resumo)])
    return (
      <div className={f.ficha}>
        <section className={f.secao} aria-label={"OC " + grupo.numero}>
          <div className="flex flex-wrap items-center gap-2">
            <h3>OC {grupo.numero}</h3>
            <span
              className={f.estado}
              data-tom={base.estado === "aberto" ? "comprado" : "neutro"}
            >
              {rotulo(base.situacaoOrdem || base.situacao, "Situação desconhecida")}
            </span>
          </div>
          {dados.editavel && temPendente && (
            <p className={f.apoio}>
              Alterar previsão e receber parcela simulam o ERP na demonstração.
              Não criam proposta interna.
            </p>
          )}
          <dl className={f.medidas}>
            {fatos.map(([label, valor, apoio]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>
                  {valor}
                  {apoio && <small>{apoio}</small>}
                </dd>
              </div>
            ))}
          </dl>
        </section>
        <section className={f.secao}>
          <h3>Itens e entregas</h3>
          {!itensGrupo.length && (
            <p className={f.vazio}>Nenhum item nesta ordem.</p>
          )}
          {itensGrupo.map((item) => (
            <ArtigoOrdem
              key={item.id}
              item={item}
              dados={dados}
              abrir={abrir}
            />
          ))}
        </section>
      </div>
    )
  }

  return (
    <div className={f.ficha}>
      {produto && (
        <Estoque
          key={produto.id + "/" + clicada}
          posicoes={saldos}
          inicial={inicial}
          unidade={produto.unidade}
          dados={dados}
          abrir={abrir}
        />
      )}
      <section className={f.secao}>
        <h3>Histórico de compras</h3>
        {dados.editavel && (
          <p className={f.apoio}>
            Alterar previsão e receber parcela simulam o ERP na demonstração.
            Não criam proposta interna.
          </p>
        )}
        {!itens.length && (
          <p className={f.vazio}>Nenhuma ordem para este produto.</p>
        )}
        {itens.map((item) => (
          <ArtigoProduto key={item.id} item={item} dados={dados} abrir={abrir} />
        ))}
      </section>
    </div>
  )
}

export function Detalhes({
  dados,
  detalhe,
  fechar,
  abrir,
}: {
  dados: Painel
  detalhe: Detalhe
  fechar: () => void
  abrir: (dialogo: Dialogo) => void
}) {
  const filiais = porId(dados.filiais)
  const produtos = porId(dados.produtos)
  const fornecedores = porId(dados.fornecedores)
  const produto = "produto" in detalhe ? produtos.get(detalhe.produto) : null
  const itens = dados.ordens.filter((item) =>
    "produto" in detalhe
      ? item.produto === detalhe.produto
      : item.ordem === detalhe.ordem
  )
  const primeiro = itens[0]
  const nomeFornecedor = (item: Ordem) =>
    fornecedores.get(item.fornecedor ?? "")?.nome ?? "Fornecedor não informado"

  return (
    <Sheet
      open
      onOpenChange={(v) => {
        if (!v) fechar()
      }}
    >
      <SheetContent className="w-full! overflow-y-auto sm:max-w-2xl!">
        <SheetHeader className="border-b pr-12">
          <SheetTitle className="text-xl font-semibold tracking-tight">
            {produto?.descricao ??
              (primeiro ? "OC " + primeiro.numero : "Registro indisponível")}
          </SheetTitle>
          <SheetDescription className={f.identificacao}>
            {produto ? (
              <>
                <span>Cód. {produto.codigo}</span>
                {produto.referencia && <span>Ref. {produto.referencia}</span>}
                <span>Unidade de estoque: {produto.unidade.toLowerCase()}</span>
              </>
            ) : (
              primeiro && (
                <>
                  <span>{nomeFornecedor(primeiro)}</span>
                  <span>{filiais.get(primeiro.filial)?.nome}</span>
                </>
              )
            )}
          </SheetDescription>
        </SheetHeader>
        <DetalhesConteudo
          dados={dados}
          detalhe={detalhe}
          fechar={fechar}
          abrir={abrir}
        />
      </SheetContent>
    </Sheet>
  )
}
