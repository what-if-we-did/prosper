/** Local calendar date (YYYY-MM-DD) of an instant, in the device's time zone. */
export function toLocalDate(instant: Date | string = new Date()): string {
  const d = typeof instant === 'string' ? new Date(instant) : instant
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

/** Local date `days` before `localDate`. */
export function shiftLocalDate(localDate: string, days: number): string {
  const [y, m, d] = localDate.split('-').map(Number)
  return toLocalDate(new Date(y, m - 1, d + days))
}

let timeFormat: { offset: number; format: Intl.DateTimeFormat } | null = null

/** Building a formatter for every row is slow; one is kept until the time zone offset changes. */
export function formatTime(instant: string): string {
  const offset = new Date().getTimezoneOffset()
  if (timeFormat?.offset !== offset) timeFormat = { offset, format: new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }) }
  return timeFormat.format.format(new Date(instant))
}

export function formatDay(localDate: string): string {
  const [y, m, d] = localDate.split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })
}
