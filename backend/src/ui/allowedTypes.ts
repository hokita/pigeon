export const CONTAINER_TYPES = ['Col', 'Row', 'Card', 'Tabs'] as const
export const ALLOWED_TYPES: readonly string[] = [
  ...CONTAINER_TYPES,
  'Header',
  'Text',
  'Caption',
  'Markdown',
  'Image',
  'Divider',
  'Table',
  'Chart',
  'Timeline',
  'Steps',
  'Alert',
  'Citation',
  'Fact',
  'Badge',
  'PriceHistory',
]
