import { Info } from 'lucide-react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import type { Notice } from '@/types/trips'

const MESSAGES: Record<Notice, string> = {
  fewer_than_three_routes:
    'Fewer than three distinct routes were found, so only the routes found are shown.',
  over_80000_lb_total:
    'With the empty truck (assumed 35,000 lb), the truck is over 80,000 lb in total. Check that this load is allowed.',
  weather_estimated:
    'Some weather values are estimates because the forecast had gaps, so a few risk levels may not match the exact forecast.',
}

export function Notices({ notices }: { notices: Notice[] }) {
  return notices.map((notice) => (
    // A note is read in turn, not announced as an alert: nothing here is an emergency.
    <Alert key={notice} role="note" className="bg-card md:shadow-float">
      <Info />
      <AlertDescription>{MESSAGES[notice]}</AlertDescription>
    </Alert>
  ))
}
