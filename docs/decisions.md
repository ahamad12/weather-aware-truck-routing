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
- **Routing and geocoding:** TomTom (truck mode, extra alternatives, free tier). Not yet tested
  with a key; HERE is the backup. The public OSRM server often returns fewer than 3 routes.
- **Hosting:** one Vercel project serving both the frontend and the API.

## Risk rule interpretation

- A value on a shared edge takes the higher band (rain 0.25 is High), and gaps belong to the
  band below (wind 34.6 is Moderate). Exception: No Travel is strictly above 1.00 rain and
  3.0 snow, as the table says `>`.
- Load rules apply strictly above 30,000 and 40,000 lb.
- The recommendation order does not mention No Travel. Fewest No Travel miles ranks first.
