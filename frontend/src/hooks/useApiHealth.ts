import { useQuery } from '@tanstack/react-query'
import { fetchHealth } from '@/services/health/healthService'

export const useApiHealth = () => useQuery({ queryKey: ['health'], queryFn: fetchHealth })
