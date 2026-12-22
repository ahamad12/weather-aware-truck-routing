import { ENDPOINTS } from '@/constants/endpoints'
import { apiGet } from '@/services/api/apiClient'
import type { Health } from '@/types/health'

export const fetchHealth = () => apiGet<Health>(ENDPOINTS.health)
