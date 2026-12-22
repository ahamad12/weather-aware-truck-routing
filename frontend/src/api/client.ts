const BASE_URL = import.meta.env.VITE_API_URL ?? ''

export async function apiGet<T>(path: string): Promise<T> {
  const response = await fetch(`${BASE_URL}/api${path}`)
  if (!response.ok) {
    throw new Error(`Request failed with status ${response.status}`)
  }
  // The API is our own, so the caller states the response shape.
  const data: T = await response.json()
  return data
}
