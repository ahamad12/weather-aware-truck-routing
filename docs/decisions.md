# Decisions

The brief wins over everything. `spec/` says what to build; this file records choices and why.

## Stack

| Area               | Choice                                      | Reason                                                                                                                                                                            |
| ------------------ | ------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| API                | Django 5.2 LTS + DRF, Python 3.14, pip      | Required framework, long-term support release                                                                                                                                     |
| Database           | PostgreSQL (16 in Docker locally and in CI) | Saved trips and cached forecasts                                                                                                                                                  |
| UI                 | React, TypeScript, Vite, Tailwind           | Required framework                                                                                                                                                                |
| Server state       | TanStack Query                              | Caching and loading/error states                                                                                                                                                  |
| Map                | MapLibre GL with OpenFreeMap tiles          | Free, no key, GPU rendering                                                                                                                                                       |
| Heatmap            | Own canvas image from cell values           | MapLibre's heatmap layer colours by point density, not by weather                                                                                                                 |
| Weather            | Open-Meteo                                  | Hourly wind, gusts, rain and snow, no key                                                                                                                                         |
| Routing and places | TomTom, with HERE as backup                 | Truck profile and alternatives; see [routing-test.md](routing-test.md). Place search uses TomTom's typeahead (not Photon, which `plan.md` still names), checked live on 4 queries |

## Open

- **Hosting:** not chosen. Open-Meteo limits calls per IP address and free hosts share
  addresses, so deploy an empty app early and call Open-Meteo from it.
- **TomTom terms:** check caching, and showing its routes on a non-TomTom map.

## Not yet confirmed

These are built into `spec/` and `backend/safety/`; change them there if rejected.

- Score on sustained wind; gusts only raise a warning.
- No Travel miles rank first, and no route is recommended if all three have them.
- Trips stay in the lower 48 states, and ETAs ignore driver rest breaks.

## Risk rule interpretation

- A value on a shared edge takes the higher band (rain 0.25 is High), and gaps belong to the
  band below (wind 34.6 is Moderate). No Travel is strictly above 1.00 rain and 3.0 snow.
- Load rules apply strictly above 30,000 and 40,000 lb.
