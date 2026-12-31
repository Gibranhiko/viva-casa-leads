import { api } from './api'
export async function getRow<T>(kind: string, id: string) {
  const data = await api<T & { createdAt: number }>('contact', { kind, id })
  return { ...data, createdAt: new Date(data.createdAt) } as T
}
export const archive = (kind: string, id: string, archived = true) =>
  api('archive', { kind, id, archived })
export const update = (kind: string, id: string, patch: object, photos?: string[]) =>
  api('update', { kind, id, patch, ...(photos ? { photos } : {}) })
export function failed() {
  window.alert('No se completó la operación. Revisa los datos, los límites o vuelve a iniciar sesión.')
}
