import { TriangleAlert } from 'lucide-react'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { describeError } from '@/lib/errors'
import type { ApiRequestError } from '@/services/api/apiClient'

type Props = {
  error: ApiRequestError
  /** Sends the same request again. Left out when there is nothing to send. */
  onRetry?: () => void
}

/** What failed, in words, with Retry when trying again could work (R33). */
export function PlanError({ error, onRetry }: Props) {
  const shown = describeError(error)

  return (
    <Alert variant="destructive">
      <TriangleAlert />
      <AlertTitle>{shown.title}</AlertTitle>
      <AlertDescription>
        <p>{shown.message}</p>
        {shown.canRetry && onRetry && (
          <Button type="button" variant="outline" size="sm" className="mt-2" onClick={onRetry}>
            Retry
          </Button>
        )}
      </AlertDescription>
    </Alert>
  )
}
