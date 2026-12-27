const yen = new Intl.NumberFormat('ja-JP', { style: 'currency', currency: 'JPY' })

const dateTime = new Intl.DateTimeFormat('ja-JP', {
  timeZone: 'Asia/Tokyo',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
})

const monthDay = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Asia/Tokyo',
  month: 'numeric',
  day: 'numeric',
})

const tokyoYear = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Tokyo', year: 'numeric' })

const rowDate = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Asia/Tokyo',
  month: 'short',
  day: 'numeric',
})

const rowDateWithYear = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Asia/Tokyo',
  month: 'short',
  day: 'numeric',
  year: 'numeric',
})

export function formatRowDate(iso: string, now = new Date()) {
  const date = new Date(iso)
  const thisYear = tokyoYear.format(date) === tokyoYear.format(now)
  return (thisYear ? rowDate : rowDateWithYear).format(date)
}

export const formatPrice = (amount: number) => yen.format(amount)

export const formatDate = (iso: string) => dateTime.format(new Date(iso))

export const shortDate = (iso: string) => monthDay.format(new Date(iso))

export const typeLabel = (type: string) => {
  const words = type.replace(/[-_]+/g, ' ')
  return words.charAt(0).toUpperCase() + words.slice(1)
}
