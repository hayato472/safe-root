export type RecordRow = {id:string,at:number}
export const TTL:number
export function recent(input:unknown,valid:string[],now?:number):RecordRow[]
export function normalize(text:string):string
export function search<T extends {id:string,name:string,address?:string}>(rows:T[],text:string):T[]
export function draft(stops:string[],detour:boolean):{path:number[][],flags:number[][],size:number}
