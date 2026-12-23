import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { CheckpointPopup } from '@/components/map/CheckpointPopup'
import { makeCheckpoint } from '@/__tests__/fixtures/trips'

const show = (overrides = {}) => render(<CheckpointPopup checkpoint={makeCheckpoint(overrides)} />)

describe('CheckpointPopup', () => {
  it("shows the mile and the ETA in the checkpoint's own time zone", () => {
    show({ mile: 125, eta: '2026-12-24T13:00:00Z', time_zone: 'America/Chicago' })

    expect(screen.getByRole('heading', { name: 'Mile 125' })).toBeInTheDocument()
    expect(screen.getByText('Thu, Dec 24, 7:00 AM CST')).toBeInTheDocument()
  })

  it('shows miles to the nearest whole number', () => {
    show({ mile: 124.6 })

    expect(screen.getByRole('heading', { name: 'Mile 125' })).toBeInTheDocument()
  })

  it('shows the level by name, never by colour alone', () => {
    show({ level: 'no_travel', wind_level: 'low' })

    // The overall level is the only place with No Travel here: the wind row says Low.
    expect(screen.getAllByText('No Travel')).toHaveLength(1)
  })

  it('shows wind, gusts, rain and snow with their units', () => {
    show({ wind_mph: 22.4, gust_mph: 31.7, rain_in_per_hr: 0.126, snow_in_per_hr: 0.5 })

    const weather = screen.getByRole('list', { name: 'Weather' })
    expect(within(weather).getByText(/Wind/)).toHaveTextContent('Wind 22 mph')
    expect(within(weather).getByText(/Gusts/)).toHaveTextContent('Gusts 32 mph')
    expect(within(weather).getByText(/Rain/)).toHaveTextContent('Rain 0.13 in/hr')
    expect(within(weather).getByText(/Snow/)).toHaveTextContent('Snow 0.50 in/hr')
  })

  it('shows the level of wind, rain and snow beside each', () => {
    show({ wind_level: 'high', rain_level: 'moderate', snow_level: 'low', level: 'high' })

    const weather = screen.getByRole('list', { name: 'Weather' })
    const row = (name: RegExp) => within(weather).getByText(name).closest('li')
    expect(row(/Wind/)).toHaveTextContent('High')
    expect(row(/Rain/)).toHaveTextContent('Moderate')
    expect(row(/Snow/)).toHaveTextContent('Low')
  })

  it('says what set the level', () => {
    show({ level: 'severe', wind_level: 'low', rain_level: 'severe', snow_level: 'severe' })

    expect(screen.getByText('Set by rain and snow')).toBeInTheDocument()
  })

  it('says so when everything is Low', () => {
    show()

    expect(screen.getByText('All weather is Low')).toBeInTheDocument()
  })

  it('shows no warnings when there are none', () => {
    show()

    expect(screen.queryByRole('list', { name: 'Warnings' })).not.toBeInTheDocument()
  })

  it('shows the gust and light-load warnings in words', () => {
    show({ gust_warning: true, gust_mph: 41, light_load_warning: true })

    const warnings = screen.getByRole('list', { name: 'Warnings' })
    expect(within(warnings).getAllByRole('listitem')).toHaveLength(2)
    expect(warnings).toHaveTextContent(/Gusts reach 41 mph/)
    expect(warnings).toHaveTextContent(/Light load/)
  })
})
