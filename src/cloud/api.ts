import axios, { isAxiosError } from "axios"
import { supabase } from "./supabase";

export const api = axios.create({
   baseURL: import.meta.env.VITE_API_URL,
   timeout: 15_000,
})

api.interceptors.request.use(async (config) => {
  const { data: { session } } = await supabase.auth.getSession()
  if (session) config.headers.Authorization = `Bearer ${session.access_token}`
  return config
})

/** The API couldn't be reached or is broken, as opposed to refusing the request.
 * Sync then writes to Supabase directly, where RLS applies the same rules. */
export function isApiUnavailable(err: unknown): boolean {
  return isAxiosError(err) && (!err.response || err.response.status >= 500)
}
