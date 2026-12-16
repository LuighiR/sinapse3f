const STATUS_MESSAGES: Partial<Record<number, string>> = {
  401: "Sessão expirada. Entre novamente.",
  403: "Você não tem permissão para esta ação.",
  429: "Muitas tentativas. Aguarde um pouco e tente novamente.",
}

export class ApiError extends Error {
  readonly status: number
  // Mensagem de domínio enviada pela API (ex.: item bloqueado na conversão).
  // Não é exibida por padrão: userFacingError continua usando os textos locais.
  readonly serverMessage?: string

  constructor(status: number, message?: unknown) {
    const safeMessage =
      status === 409 && message === "E-mail já cadastrado"
        ? "E-mail já cadastrado"
        : STATUS_MESSAGES[status]
    super(safeMessage ?? "Não foi possível concluir a solicitação.")
    this.name = "ApiError"
    this.status = status
    this.serverMessage =
      typeof message === "string" && message.trim() ? message : undefined
  }
}

export function userFacingError(error: unknown, fallback: string) {
  if (error instanceof ApiError) {
    if (error.status === 409 && error.message === "E-mail já cadastrado")
      return error.message
    return STATUS_MESSAGES[error.status] ?? fallback
  }
  if (
    error instanceof TypeError &&
    /^(Failed to fetch|NetworkError when attempting to fetch resource\.|Load failed)$/.test(
      error.message
    )
  ) {
    return "Erro de conexão. Tente novamente."
  }
  return fallback
}
