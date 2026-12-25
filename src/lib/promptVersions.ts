// Saved prompts and prompt history, kept apart per place where a prompt is written ("scope").

export interface PromptVersion {
  id: string
  scope: string
  text: string
  /** Named versions stay until deleted; the others are history and drop out after a while. */
  name?: string
  createdAt: number
}

export const HISTORY_LIMIT = 20

/** Newest first, named versions before history. */
export function versionsOf(list: PromptVersion[], scope: string): { saved: PromptVersion[]; history: PromptVersion[] } {
  const own = list.filter((item) => item.scope === scope).sort((a, b) => b.createdAt - a.createdAt)
  return { saved: own.filter((item) => item.name), history: own.filter((item) => !item.name) }
}

/** Add a used or replaced prompt to the history. A text that is already known only moves to the top. */
export function recordVersion(list: PromptVersion[], entry: Omit<PromptVersion, 'name'>): PromptVersion[] {
  if (!entry.text.trim()) return list
  const known = list.find((item) => item.scope === entry.scope && item.text === entry.text)
  if (known?.name) return list
  const next = [{ ...entry, id: known?.id ?? entry.id }, ...list.filter((item) => item !== known)]
  const extra = new Set(versionsOf(next, entry.scope).history.slice(HISTORY_LIMIT))
  return next.filter((item) => !extra.has(item))
}

/** Keep a prompt under a name. The same name in the same scope is replaced. */
export function saveVersion(list: PromptVersion[], entry: PromptVersion & { name: string }): PromptVersion[] {
  return [entry, ...list.filter((item) => item.scope !== entry.scope || (item.name !== entry.name && (item.name || item.text !== entry.text)))]
}

/** The first line that differs from the automatic prompt: enough to tell versions apart in a list. */
export function changedLine(text: string, base: string): string {
  const known = new Set(base.split('\n').map((line) => line.trim()))
  const lines = text.split('\n').map((line) => line.trim()).filter(Boolean)
  return lines.find((line) => !known.has(line)) ?? lines[0] ?? ''
}

export const hasLine = (text: string, line: string) => text.split('\n').some((item) => item.trim() === line)

/** Add the line at the end, or take it out again. */
export const toggleLine = (text: string, line: string) =>
  hasLine(text, line) ? text.split('\n').filter((item) => item.trim() !== line).join('\n') : `${text.trimEnd()}\n${line}`
