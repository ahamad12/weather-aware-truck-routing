/** The same A and B discs as on the map, so the form and the map can be read together. */
export function Endpoint({ letter }: { letter: 'A' | 'B' }) {
  return (
    <span
      aria-hidden
      className="flex size-5 shrink-0 items-center justify-center rounded-full bg-foreground text-[0.6875rem] font-bold text-background"
    >
      {letter}
    </span>
  )
}
