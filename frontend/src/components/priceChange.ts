type PriceChange = { amount: number; percent: number }

export const signedPercent = ({ amount, percent }: PriceChange) =>
  `${amount < 0 ? '−' : '+'}${Math.abs(percent)}%`

export const changeToneClass = ({ amount }: PriceChange) =>
  amount < 0 ? 'text-green-700 dark:text-green-400' : 'text-red-700 dark:text-red-400'
