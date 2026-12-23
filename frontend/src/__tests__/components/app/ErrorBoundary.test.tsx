import { render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ErrorBoundary } from '@/components/app/ErrorBoundary'

afterEach(() => vi.restoreAllMocks())

function Broken(): never {
  throw new Error('boom')
}

describe('ErrorBoundary', () => {
  it('shows the page when nothing is wrong', () => {
    render(
      <ErrorBoundary>
        <p>the page</p>
      </ErrorBoundary>,
    )

    expect(screen.getByText('the page')).toBeInTheDocument()
  })

  it('says something went wrong and offers a reload, instead of a blank screen', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})

    render(
      <ErrorBoundary>
        <Broken />
      </ErrorBoundary>,
    )

    expect(screen.getByRole('alert')).toHaveTextContent('Something went wrong on this page')
    expect(screen.getByRole('button', { name: 'Reload' })).toBeInTheDocument()
  })
})
