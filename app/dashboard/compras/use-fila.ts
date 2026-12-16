"use client"

// Leituras da tela de Compras com cancelamento e descarte de respostas
// fora de ordem: a fila paginada da Reposição e o painel completo das abas.
import { useCallback, useEffect, useState } from "react"
import { api } from "@/lib/api"
import { userFacingError } from "@/lib/api-errors"
import { criarConsulta } from "./consulta-fila"
import {
  PADRAO,
  mudar as aplicar,
  rotaFila,
  type ParametrosFila,
  type RespostaFila,
} from "./fila"
import type { Painel } from "./modelo"

type Acesso = { tenantId: string; token: string } | null

function agora() {
  return new Date().toLocaleTimeString("pt-BR")
}

// Fila da Reposição: recarrega ao mudar parâmetros, ao voltar à aba, a cada
// 60 s e ao voltar a página visível. Só a página corrente é lida.
export function useFila(acesso: Acesso, ativo: boolean, pausado: boolean) {
  const [params, setParams] = useState<ParametrosFila>(PADRAO)
  const [resposta, setResposta] = useState<RespostaFila | null>(null)
  const [erro, setErro] = useState("")
  const [carregando, setCarregando] = useState(false)
  const [atualizado, setAtualizado] = useState("")
  const [consulta] = useState(criarConsulta)
  const tenantId = acesso?.tenantId ?? ""
  const token = acesso?.token ?? ""

  const carregar = useCallback(
    async (p: ParametrosFila) => {
      if (!tenantId || !token) return
      setCarregando(true)
      const r = await consulta.executar((signal) =>
        api<RespostaFila>(rotaFila(p), {
          tenantId,
          token,
          cache: "no-store",
          signal,
        })
      )
      if (r.estado === "obsoleta") return
      setCarregando(false)
      if (r.estado === "ok") {
        setResposta(r.valor)
        setErro("")
        setAtualizado(agora())
      } else
        setErro(
          userFacingError(
            r.erro,
            "Falha na leitura da fila de reposição. Confira a conexão."
          )
        )
    },
    [consulta, tenantId, token]
  )

  useEffect(() => {
    if (!ativo) return
    const inicial = window.setTimeout(() => void carregar(params), 0)
    return () => window.clearTimeout(inicial)
  }, [ativo, params, carregar])

  useEffect(() => {
    if (!ativo || pausado) return
    const revalidar = () => {
      if (!document.hidden) void carregar(params)
    }
    const periodo = window.setInterval(revalidar, 60000)
    document.addEventListener("visibilitychange", revalidar)
    return () => {
      window.clearInterval(periodo)
      document.removeEventListener("visibilitychange", revalidar)
    }
  }, [ativo, pausado, params, carregar])

  // Sair da Reposição cancela a leitura pendente da fila.
  useEffect(() => {
    if (ativo) return
    consulta.cancelar()
    const t = window.setTimeout(() => setCarregando(false), 0)
    return () => window.clearTimeout(t)
  }, [ativo, consulta])

  const mudar = useCallback(
    (patch: Partial<ParametrosFila>) => setParams((atual) => aplicar(atual, patch)),
    []
  )
  const recarregar = useCallback(() => carregar(params), [carregar, params])

  return { params, mudar, resposta, erro, carregando, atualizado, recarregar }
}

// Painel completo (GET /compras), só para abas e edição que precisam dele.
// Com `revalidar`, relê a cada 60 s e ao voltar a página visível, como a tela
// antiga fazia nas abas Produtos, OC e Relatórios. Edição aberta pausa.
export function useCompleto(acesso: Acesso, revalidar = false) {
  const [dados, setDados] = useState<Painel | null>(null)
  const [erro, setErro] = useState("")
  const [carregando, setCarregando] = useState(false)
  const [atualizado, setAtualizado] = useState("")
  const [consulta] = useState(criarConsulta)
  const tenantId = acesso?.tenantId ?? ""
  const token = acesso?.token ?? ""

  // Devolve o painel lido, ou null em erro ou leitura substituída.
  const carregar = useCallback(async (): Promise<Painel | null> => {
    if (!tenantId || !token) return null
    setCarregando(true)
    const r = await consulta.executar((signal) =>
      api<Painel>("/compras", { tenantId, token, cache: "no-store", signal })
    )
    if (r.estado === "obsoleta") return null
    setCarregando(false)
    if (r.estado === "ok") {
      setDados(r.valor)
      setErro("")
      setAtualizado(agora())
      return r.valor
    }
    setErro(
      userFacingError(
        r.erro,
        "Falha na leitura de Compras. Confira a conexão com o banco."
      )
    )
    return null
  }, [consulta, tenantId, token])

  useEffect(() => {
    if (!revalidar) return
    const atualizar = () => {
      if (!document.hidden) void carregar()
    }
    const periodo = window.setInterval(atualizar, 60000)
    document.addEventListener("visibilitychange", atualizar)
    return () => {
      window.clearInterval(periodo)
      document.removeEventListener("visibilitychange", atualizar)
    }
  }, [revalidar, carregar])

  // Resultado de uma mutação já é o painel completo mais recente.
  const definir = useCallback(
    (painel: Painel) => {
      consulta.cancelar()
      setCarregando(false)
      setDados(painel)
      setErro("")
      setAtualizado(agora())
    },
    [consulta]
  )

  return { dados, erro, carregando, atualizado, carregar, definir }
}
