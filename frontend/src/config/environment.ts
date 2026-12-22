export const environment = {
  // Empty locally: the Vite dev server proxies /api to Django.
  apiUrl: import.meta.env.VITE_API_URL ?? '',
} as const
