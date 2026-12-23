import { Component, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'

/** The last line of defence: a fault in drawing the page says so instead of leaving it blank. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  override render() {
    if (!this.state.failed) return this.props.children
    return (
      <div role="alert" className="grid justify-items-start gap-3 p-6">
        <p className="font-semibold">Something went wrong on this page.</p>
        <p className="text-sm">
          A planned trip is kept in the address, so reloading brings it back.
        </p>
        <Button type="button" onClick={() => window.location.reload()}>
          Reload
        </Button>
      </div>
    )
  }
}
