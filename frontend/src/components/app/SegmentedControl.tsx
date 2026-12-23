import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { cn } from '@/lib/utils'

type Option<T> = { value: T; label: string; name?: string }

type Props<T extends string> = {
  options: Option<T>[]
  value: T
  onChange: (value: T) => void
  size?: 'default' | 'sm'
  className?: string
  'aria-label'?: string
  'aria-labelledby'?: string
  'aria-describedby'?: string
}

/** One of a few choices, with a teal thumb that slides to the chosen one. */
export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  size = 'default',
  className,
  ...aria
}: Props<T>) {
  const chosen = options.findIndex((option) => option.value === value)

  return (
    <div className={cn('rounded-lg bg-well p-1', className)}>
      <ToggleGroup
        {...aria}
        size={size}
        spacing={0}
        value={[value]}
        className="relative grid w-full auto-cols-fr grid-flow-col"
        onValueChange={(next) => {
          // Pressing the chosen one again would clear it, and one must always be chosen.
          const picked = options.find((option) => option.value === next[0])
          if (picked) onChange(picked.value)
        }}
      >
        <span
          aria-hidden
          className="absolute inset-y-0 left-0 rounded-md bg-primary ease-[cubic-bezier(0.22,1,0.36,1)] motion-safe:transition-transform motion-safe:duration-200"
          style={{ width: `${100 / options.length}%`, transform: `translateX(${chosen * 100}%)` }}
        />
        {options.map((option) => (
          <ToggleGroupItem
            key={option.value}
            value={option.value}
            aria-label={option.name}
            className="relative rounded-md hover:bg-transparent aria-pressed:bg-transparent aria-pressed:text-primary-foreground data-[spacing=0]:rounded-md"
          >
            {option.label}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </div>
  )
}
