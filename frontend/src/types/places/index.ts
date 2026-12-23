/** A place in the lower 48 states, as the API sends and accepts it (spec/openapi.yaml `Place`). */
export type Place = {
  name: string
  lat: number
  lon: number
}
