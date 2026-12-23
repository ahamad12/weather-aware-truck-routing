import { vi } from 'vitest'

/** jsdom has no canvas drawing. This gives one that keeps the last pixels painted. */
export function fakeCanvas() {
  const painted: Uint8ClampedArray[] = []
  const context = {
    createImageData: (width: number, height: number) => ({
      data: new Uint8ClampedArray(width * height * 4),
    }),
    putImageData: vi.fn<(image: { data: Uint8ClampedArray }) => void>((image) => {
      painted.push(Uint8ClampedArray.from(image.data))
    }),
  }
  // Each test file has its own jsdom, so this does not need undoing.
  Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
    configurable: true,
    value: () => context,
  })
  return { painted, context }
}
