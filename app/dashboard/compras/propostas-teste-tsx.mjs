// Ganchos de carregamento para os testes node do pacote propostasUI.
// Mesma base de teste-tsx.mjs (transpila .ts/.tsx, resolve "@/", troca CSS
// modules por Proxy), acrescentando dublês para módulos que só existem no
// runtime do Next (next/navigation) e que o node --test não resolve sozinho.
import { existsSync, readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"
import ts from "typescript"

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..")
const extensoes = ["", ".ts", ".tsx", "/index.ts", "/index.tsx"]
const dubles = {
  "next/navigation": "export const useRouter = () => ({ push(){}, replace(){}, back(){}, refresh(){} })",
  "next/link": "export default function Link() { return null }",
  "sonner": "export const toast = () => {}; export const Toaster = () => null; export default { toast }",
}

function localizar(base) {
  for (const extensao of extensoes) {
    const caminho = base + extensao
    if (existsSync(caminho) && !caminho.endsWith("/")) {
      if (extensao === "" && !/\.[cm]?[jt]sx?$/.test(caminho)) continue
      return pathToFileURL(caminho).href
    }
  }
  return null
}

export async function resolve(especificador, contexto, proximo) {
  if (Object.hasOwn(dubles, especificador))
    return { url: "duble:" + especificador, shortCircuit: true }
  if (especificador.endsWith(".module.css"))
    return { url: "css-modulo:" + especificador, shortCircuit: true }
  const pai = contexto.parentURL?.startsWith("file:")
    ? fileURLToPath(contexto.parentURL)
    : null
  const doProjeto = pai && !pai.includes("node_modules")
  if (especificador.startsWith("@/")) {
    const url = localizar(join(raiz, especificador.slice(2)))
    if (url) return { url, shortCircuit: true }
  } else if (doProjeto && especificador.startsWith(".")) {
    const url = localizar(join(dirname(pai), especificador))
    if (url) return { url, shortCircuit: true }
  }
  return proximo(especificador, contexto)
}

export async function load(url, contexto, proximo) {
  if (url.startsWith("duble:"))
    return {
      format: "module",
      shortCircuit: true,
      source: dubles[url.slice("duble:".length)],
    }
  if (url.startsWith("css-modulo:"))
    return {
      format: "module",
      shortCircuit: true,
      source:
        "export default new Proxy({}, { get: (_, chave) => typeof chave === 'string' ? chave : undefined })",
    }
  if (
    url.startsWith("file:") &&
    /\.tsx?$/.test(url) &&
    !url.includes("node_modules")
  ) {
    const arquivo = fileURLToPath(url)
    const { outputText } = ts.transpileModule(readFileSync(arquivo, "utf8"), {
      fileName: arquivo,
      compilerOptions: {
        module: ts.ModuleKind.ESNext,
        target: ts.ScriptTarget.ES2022,
        jsx: ts.JsxEmit.ReactJSX,
        esModuleInterop: true,
        verbatimModuleSyntax: false,
      },
    })
    return { format: "module", shortCircuit: true, source: outputText }
  }
  return proximo(url, contexto)
}
