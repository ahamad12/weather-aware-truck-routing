import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { PlanError } from '@/components/trips/PlanError'
import { ApiRequestError } from '@/services/api/apiClient'
import type { ErrorCode } from '@/types/trips'

const fail = (code: ErrorCode) => new ApiRequestError(503, { code, message: 'From the API.' })

describe('PlanError', () => {
  it('names what failed and what to do', () => {
    render(<PlanError error={fail('routing_unavailable')} onRetry={() => {}} />)

    const alert = screen.getByRole('alert')
    expect(alert).toHaveTextContent('Routing is not working right now')
    expect(alert).toHaveTextContent('try again')
  })

  it('offers Retry for a failure that could pass, and sends it when pressed', async () => {
    const onRetry = vi.fn<() => void>()
    render(<PlanError error={fail('weather_unavailable')} onRetry={onRetry} />)

    await userEvent.click(screen.getByRole('button', { name: 'Retry' }))

    expect(onRetry).toHaveBeenCalledOnce()
  })

  it('offers no Retry when the same request would fail the same way', () => {
    render(<PlanError error={fail('no_route')} onRetry={() => {}} />)

    expect(screen.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument()
  })

  it('offers no Retry when there is nothing to retry with', () => {
    render(<PlanError error={fail('network_error')} />)

    expect(screen.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument()
  })
})
