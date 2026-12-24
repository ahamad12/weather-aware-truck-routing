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
| Look               | One dark navy theme with teal, borderless   | The owner's choice. Areas are told apart by fill and spacing                                                                                                                      |
| Base map           | OpenFreeMap `dark`, recoloured in the app   | It is neutral black with faint names, and one label sits under its roads                                                                                                          |
| Risk colours       | Severe and No Travel made lighter           | The darker red and purple could hardly be seen on navy                                                                                                                            |
| Weather            | Open-Meteo                                  | Hourly wind, gusts, rain and snow, no key                                                                                                                                         |
| Routing and places | TomTom, with HERE as backup                 | Truck profile and alternatives; see [routing-test.md](routing-test.md). Place search uses TomTom's typeahead (not Photon, which `plan.md` still names), checked live on 4 queries |

## Open

- **Hosting:** Vercel Hobby and Neon, both free and in Oregon (the owner's choice). Not deployed
  yet, and Vercel Services is in beta. Open-Meteo limits calls per IP address and free hosts share
  addresses, so test it from Vercel first.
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

## Ranking

- Average risk is compared to three decimals. With two, 50 and 30 Moderate miles on a 3,550-mile
  trip both came to 1.01, so the faster route won despite its worse weather. The owner approved
  this on 24 Dec 2026. `plan.md` still says two.
- Severe or High miles that round to the same whole mile tie on that rule, but part of a mile can
  still decide through average risk: 0.4 of a Severe mile on a 500-mile trip is 0.002.
- Route cards show three decimals too, so routes that rank differently never look equal there.
- The destination checkpoint covers half of the road left after the last whole interval. When all
  routes end in the same Moderate, High or Severe weather, that share is shown but not compared
  (R37). The owner approved this on 24 Dec 2026.
- Trips saved before this change keep their stored order and reason.

## Weather interpretation

- Rain is Open-Meteo's `rain` plus `showers`. `rain` alone leaves out the showers of a storm, so a
  thunderstorm would score too low. If either part has a gap, the sum has a gap.
- Open-Meteo stamps gusts, rain and snow at the _end_ of the hour they describe, and wind at the
  moment of the stamp. So wind is blended between the readings either side of the ETA, and the
  other three come from the hour that contains the ETA: 14:20 uses the 15:00 stamp. An ETA exactly
  on the hour uses that hour's stamp, so 15:00 uses 15:00.
- The forecast reaches the end of the 16th day counting today, in UTC (23 Dec to 7 Jan, as seen on
  23 Dec). An ETA whose stamp is after that is refused as `beyond_forecast`, before any request.
- Forecasts are saved per 0.1 degree cell for one hour, and reused only if they cover every hour a
  trip needs. A gap is saved as a gap.
- A gap in a needed hour is handled in a fixed order: fetch that cell again (ignoring the saved
  copy, with 3 hours either side); fill a gap of up to 2 hours with the larger of the real values
  either side, which for wind, gusts, rain and snow is the worse one, so a guess never looks calmer
  than its neighbours; use the nearest of the 8 neighbouring cells. Each of the last two sets the
  trip notice `weather_estimated`. If all three fail the trip fails (`weather_unavailable`).
- Not confirmed: that this relaxes R19. It was written as "error, never Low". The owner chose all
  three steps, in this order, on 23 Dec 2026.

## Trip endpoint

- Request limits per IP address: planning a trip 6 a minute (`TRIPS_RATE_LIMIT`), place search 60 a
  minute (`PLACES_RATE_LIMIT`). Opening a saved trip is not limited. Counts live in each server
  process, so with several workers the real limit is higher; set `NUM_PROXIES` behind a proxy so
  the visitor's address is used, not the proxy's.
- Planning a long trip is slow: Seattle to Miami took 46 s (routing, weather and saving). Run
  gunicorn with `--timeout 120`, as its 30 s default would cut the request off.
- ETAs include some traffic. `traffic=false` still reports about 150 s of traffic delay on a route,
  so ETAs are close to, not exactly, free-flow times. Known limit.
- Checkpoint time zones come from the checkpoint's position. A point over open water, such as a
  long bridge, takes the zone of the checkpoint before it.
- The empty truck weight (35,000 lb) is added to the load only for routing and the 80,000 lb notice.
  Risk rules use the load alone, as the brief's thresholds are in load terms. Not confirmed by the owner.
- The recommended route is the first ranked one unless it crosses No Travel weather; then there is
  none, and the reason says not to drive.

## Heatmap

Defaults chosen while building it; none is confirmed by the owner.

- The corridor is the grid cells the routes pass through plus one cell either side. Cells are a
  whole number of 0.1 degrees, the smallest that needs at most 300: 0.3 degrees for Denver to
  Omaha, 1.1 for New York to Los Angeles.
- A cell takes the forecast at its centre, so on a long trip one value stands for a square about
  75 miles across. A checkpoint can therefore differ from the cell around it.
- A gap of up to 2 hours is filled as for a checkpoint. A longer gap, an hour past the end of the
  forecast, or an hour before today (a trip opened later) is left clear. Unlike a checkpoint, the
  heatmap does not fetch again or borrow a neighbouring cell.
- 10 heatmaps a minute per IP address (`HEATMAP_RATE_LIMIT`). Responses are gzip compressed.
