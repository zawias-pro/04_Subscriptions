import PocketBase from 'pocketbase'

const envUrl =
  typeof import.meta.env !== 'undefined' ? import.meta.env.VITE_POCKETBASE_URL : undefined
const fallbackUrl = typeof window !== 'undefined' ? window.location.origin : 'http://127.0.0.1:8090'
const pb = new PocketBase(envUrl || fallbackUrl)

export { pb }
