export type EditorDepartureIntent = "context-change" | "destination" | "section" | "access-loss"

export type ProtectedEditorWork = Readonly<{
  draft: unknown
  discard: () => void | Promise<void>
}>

export type EditorDepartureRequest = (
  continuation: () => void,
  onCancel?: () => void,
  intent?: EditorDepartureIntent,
) => ProtectedEditorWork | void
