import { onlineManager, useMutation, useQuery } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it } from 'vitest'
import { AppProviders } from '@/providers/AppProviders'

afterEach(() => onlineManager.setOnline(true))

const offline = () => Promise.reject(new Error('offline'))

function Probe() {
  const query = useQuery({ queryKey: ['probe'], queryFn: offline, retry: false })
  const mutation = useMutation({ mutationFn: offline })
  return (
    <>
      <p>query {query.status}</p>
      <p>mutation {mutation.status}</p>
      <button type="button" onClick={() => mutation.mutate()}>
        send
      </button>
    </>
  )
}

describe('when the browser says it is offline', () => {
  it('still sends requests, so they fail with a message instead of waiting for ever', async () => {
    onlineManager.setOnline(false)
    render(
      <AppProviders>
        <Probe />
      </AppProviders>,
    )

    await userEvent.click(screen.getByRole('button', { name: 'send' }))

    expect(await screen.findByText('query error')).toBeInTheDocument()
    expect(await screen.findByText('mutation error')).toBeInTheDocument()
  })
})
