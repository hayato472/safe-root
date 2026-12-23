/** API で照合済みの地点 ID → 正式名称。 */
export type Options = Readonly<{
  origins: Readonly<Record<string,string>>
  sites: Readonly<Record<string,string>>
}>
