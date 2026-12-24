# Design decisions

Each entry gives the reason for a choice and what follows from it.

## Technology

| Area              | Choice                          | Reason                                                                                          |
| ----------------- | ------------------------------- | ----------------------------------------------------------------------------------------------- |
| API               | Django 5.2 LTS, Python 3.14     | Required framework, on a long-term support release                                              |
| Database          | PostgreSQL                      | Holds saved trips and cached forecasts                                                          |
| UI                | React, TypeScript, Vite         | Required framework, with strict types                                                           |
| Server data       | TanStack Query                  | Handles caching, loading and errors                                                             |
| Routes and places | TomTom                          | Truck profile, alternatives and travel times along the route (see [the tests](routing-test.md)) |
| Weather           | Open-Meteo                      | Hourly wind, gusts, rain and snow, without a key                                                |
| Map               | MapLibre GL with OpenFreeMap    | Free, no key, drawn on the GPU. The dark style is recoloured navy so place names stand out      |
| Hosting           | Vercel and Neon, both in Oregon | Free plans, with the app and database close together                                            |

## Risk

**The higher level wins on a shared edge.** The brief's rain and snow bands share their edges, so
0.25 in/hr of rain is High. A value between two bands belongs to the lower one: 34.6 mph is Moderate.
No Travel starts strictly above 1.00 in/hr of rain and 3.0 of snow. The load rules apply strictly
above 30,000 and 40,000 lb.

**Sustained wind sets the level.** The brief gives one wind figure. A gust in a worse band adds a
warning and does not change the level.

**Risk rules use the load alone.** The brief's limits are for the load. The empty truck, assumed to
weigh 35,000 lb, is added only for routing and for the notice above 80,000 lb in total.

## Routes

**Routes must differ.** A route shares at most 80% of its road with each other route and takes at most
25% longer than the fastest. The time limit loosens to 40% and then 60% when fewer than three
qualify. After that, the app generates routes through side points, held to the same tests.

**Similar routes are a last resort.** If there are still fewer than three, 90% and then 95% shared
road is allowed. This only adds routes, so a similar route never replaces a more distinct one.
Phoenix to Flagstaff went from one route to three.

## Ranking

**No Travel comes first.** The brief's list does not mention it. A route with any No Travel weather is
never recommended, and when every route has some, the app says not to drive.

**Average risk is compared to three decimals.** With two, 50 and 30 Moderate miles on a 3,550-mile
trip both came to 1.01, so the faster route won despite its worse weather. The route cards show three
decimals as well. Miles are compared to the nearest mile, so part of a Severe mile counts only
through the average.

**Shared destination weather is not compared.** The last checkpoint stands for half of the road left
after the last whole interval. When all routes end in the same Moderate, High or Severe weather, that
share would reward a route only for its length. It is shown but left out of the comparison.

## Weather

**Each reading is matched to the hour it describes.** Open-Meteo gives wind at the moment of its time
stamp, and gusts, rain and snow for the hour before it. Wind is blended between the readings either
side of the ETA. The other three come from the hour that contains it, so 14:20 uses the 15:00 stamp.

**Rain includes showers.** Open-Meteo reports them apart, and `rain` alone would score a thunderstorm
too low. A gap in either makes a gap in the sum.

**A gap is never scored as Low.** The app tries three steps in order:

1. Fetch the place again, with 3 hours either side.
2. Fill a gap of up to 2 hours with the worse of the real hours either side.
3. Use the nearest neighbouring forecast cell.

Steps 2 and 3 tell the driver that some weather is an estimate. If all three fail, the trip fails
with a clear message.

**Forecasts are cached for an hour**, for each 0.1 degree cell, and used again only if they cover
every hour the trip needs. Each batch is saved as it arrives, so a retry continues where it stopped.

**A trip must end within the forecast.** It reaches the end of the 16th day, counting today, in UTC.

## Times

**The default departure is the next whole hour in New York.** The departure is read on the origin's
clock, and the browser's own hour may already have passed there. New York's clock is the furthest
ahead in the lower 48, so its next hour is always valid. For a western origin it is up to 3 hours
later than needed.

**ETAs come from the routing service**, not from a constant speed. TomTom includes about 150 seconds
of traffic on a route even with traffic off, so ETAs are close to free-flow times, not equal to them.

**Each checkpoint uses its own time zone.** One over open water takes the zone of the checkpoint
before it.

## Heatmap

**Values are drawn as they are.** MapLibre's heatmap layer colours by how close points are, so crowded
checkpoints would look dangerous in calm weather. The app paints one square for each forecast.

**The grid grows with the trip.** It covers the routes and one square either side, with the smallest
squares that need at most 300: 0.3 degrees for Denver to Omaha, 1.1 for New York to Los Angeles. Each
square shows the forecast at its centre, so on a long trip a checkpoint can differ from the square
around it.

**Missing weather stays clear.** A gap of up to 2 hours is filled as for a checkpoint. A longer gap,
or an hour outside the forecast, is left empty and never coloured Low.

## Operation

**Requests are limited per address**, because planning a trip uses the routing and weather quotas:
6 trips, 60 place searches and 10 heatmaps a minute. Opening a saved trip is not limited. Counts live
in each server process, so several processes allow more.

**Shared hosting can reach the weather limit.** Open-Meteo counts requests per address, and free hosts
share addresses. The app names the service that refused and offers Retry.

**Long trips need a long timeout.** Seattle to Miami took 46 seconds, so gunicorn runs with
`--timeout 120`.
