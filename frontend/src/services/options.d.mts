export type Options = Readonly<{
  origins: Readonly<Record<string,string>>
  sites: Readonly<Record<string,string>>
}>
export function loadOptions(signal: AbortSignal): Promise<Options>
