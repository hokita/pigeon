export function migrateUi(ui: unknown): { schemaVersion: 1; root: unknown } | null {
  if (typeof ui !== 'object' || ui === null || !('schemaVersion' in ui) || !('root' in ui))
    return null
  const { schemaVersion, root } = ui
  if (schemaVersion !== 1 || typeof root !== 'object' || root === null) return null
  return { schemaVersion: 1, root }
}
