# Decisions and open questions

## Stack

| Area         | Choice                             | Reason                                                  |
| ------------ | ---------------------------------- | ------------------------------------------------------- |
| API          | Django 5.2 LTS + DRF               | Required framework, long-term support release           |
| UI           | React + TypeScript + Vite          | Required framework                                      |
| Map          | MapLibre GL with OpenFreeMap tiles | GPU rendering with a built-in heatmap layer, no API key |
| Server state | TanStack Query                     | Caching and loading/error states                        |

## Proposed, not yet built

- **Weather:** Open-Meteo (hourly wind, rain and snowfall, no API key).
- **Routing:** needs a provider that returns 3 long-haul alternatives. HERE supports truck
  mode but needs an API key; the public OSRM server needs none but has no truck profile and
  does not always return 3 routes.

## Ambiguities in the risk rules

- Table ranges share edges (rain 0.25 is in both Moderate and High) and leave gaps (wind
  34-35). Assumption: each band starts at its lower bound.
- The recommendation order does not mention No Travel. Assumption: fewest No Travel miles
  ranks before fewest Severe miles.
