export const MIN_PASSWORD_LENGTH = 12
export const MAX_PASSWORD_LENGTH = 128

const COMMON_PASSWORDS = new Set([
  "123456789012",
  "senha1234567",
  "password1234",
  "qwerty123456",
])

export function validatePassword(
  password: string,
  { email }: { email: string }
) {
  const errors: string[] = []
  const trimmed = password.trim()
  const normalized = trimmed.normalize("NFKC").toLowerCase()
  const username = email.trim().normalize("NFKC").toLowerCase().split("@")[0]

  if (
    trimmed.length < MIN_PASSWORD_LENGTH ||
    trimmed.length > MAX_PASSWORD_LENGTH
  ) {
    errors.push(
      `Use de ${MIN_PASSWORD_LENGTH} a ${MAX_PASSWORD_LENGTH} caracteres na senha.`
    )
  }
  if (username && normalized.includes(username)) {
    errors.push(
      "A senha deve ser diferente do seu e-mail e do nome antes do @."
    )
  }
  if (COMMON_PASSWORDS.has(normalized.trim())) {
    errors.push("Escolha uma senha menos comum.")
  }
  return errors
}
