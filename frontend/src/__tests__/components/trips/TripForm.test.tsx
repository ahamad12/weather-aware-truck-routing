import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { TripForm } from '@/components/trips/TripForm'

describe('TripForm', () => {
  it('asks for every trip input', () => {
    render(<TripForm />)

    for (const label of ['Origin', 'Destination', 'Departure', 'Load weight (lb)']) {
      expect(screen.getByLabelText(label)).toBeRequired()
    }
  })
})
