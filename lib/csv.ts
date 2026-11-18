const FORMULA_PREFIX = /^(?:[\t\r\n]|\s*[=+\-@＝＋－＠])/u

export function escapeCsvValue(value: string) {
  const escaped = FORMULA_PREFIX.test(value) ? `'${value}` : value
  return /[;"\r\n]/.test(escaped)
    ? `"${escaped.replaceAll('"', '""')}"`
    : escaped
}

export function toCsvLine(values: string[]) {
  return values.map(escapeCsvValue).join(";")
}
