# Weather-aware truck routing: build plan

Dec 22, 2026 · @Ahamad

The app can be built on free services, but two of them need care. No free routing service I tested returned 3 routes on every trip, so the app must generate the missing ones. And the free weather service limits calls by internet address, so cheap shared hosting can fail through no fault of ours.

## Services

| Job          | Pick                                                                                                                                                    | Why                                                                                   | Limit or risk                                                                                                                                                                       |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Routing      | [TomTom](https://docs.tomtom.com/routing-api/documentation/routing/common-routing-parameters), with [HERE](https://developers.here.com/plans) as backup | Truck size and weight, up to 5 alternatives, travel time at points along the route    | [20,000 free requests a month, no card](https://docs.tomtom.com/pricing). It may return fewer routes than asked. Needs a key, so not yet tested                                     |
| Place search | [Photon](https://github.com/komoot/photon)                                                                                                              | Suggestions as you type, no key                                                       | No uptime promise; 1 of my 3 searches connected, which may be my own network. TomTom’s geocoder is the backup                                                                       |
| Weather      | [Open-Meteo](https://open-meteo.com/en/docs)                                                                                                            | Hourly wind, gusts, rain and snow in mph and inches; many places per request; 16 days | [600 calls a minute, 10,000 a day](https://open-meteo.com/en/pricing), non-commercial use, [counted per internet address](https://github.com/open-meteo/open-meteo/discussions/853) |
| Map          | MapLibre with [OpenFreeMap](https://openfreemap.org) tiles                                                                                              | Free, no key, no request limit                                                        | No uptime promise                                                                                                                                                                   |
| Hosting      | [DigitalOcean server, $6 a month](https://www.digitalocean.com/pricing/droplets)                                                                        | Its own internet address, and it never sleeps                                         | You pay for it and need an account                                                                                                                                                  |

### Do we really get 3 routes?

Not reliably. I asked for 3 on each trip from two free services that need no key:

| Trip                              | OSRM (car) | Valhalla (truck) |
| --------------------------------- | ---------- | ---------------- |
| Kansas City to St. Louis, 248 mi  | 1          | 2                |
| Salt Lake City to Boise, 340 mi   | 1          | 2                |
| Dallas to Atlanta, 784 mi         | 2          | 1                |
| Denver to Chicago, 1,005 mi       | 2          | 3                |
| Los Angeles to Chicago, 2,019 mi  | 2          | Refused          |
| New York to Los Angeles, 2,795 mi | 2          | Refused          |
| Seattle to Miami, 3,326 mi        | 2          | Refused          |

Valhalla’s public server refuses trips over 1,500 km (932 miles in a straight line). OpenRouteService, another common pick, only offers alternatives [up to 100 km](https://giscience.github.io/openrouteservice/hosted-api-restrictions).

**The fix works once detours are repaired.** I sent routes through a point to the side of the main one, on five of these trips. Each trip got extra routes, but on short trips many of them doubled back or repeated the main road. On the three longest they took 4% to 24% longer than the fastest route. On the two shortest they took 20% to 90% longer, so short trips need the most care. A stricter second test, which moves the side point when it causes a detour, reached 3 distinct routes on all five trips it covered. Both tests used car routes. The Research tab has the method.

### Will the free weather limit hold?

Yes for normal trips, if results are cached. The worst case is New York to Los Angeles every 10 miles: about 840 checkpoints plus 300 heatmap cells.

- **Counting is unclear.** Open-Meteo’s [own article](https://openmeteo.substack.com/p/weather-data-for-multiple-locations) gives a formula that makes this about 160 calls. If each place counts as a full call it is 1,140, which breaks the 600-a-minute limit. Task 3 measures it.
- **Shared hosting is the real risk.** My cloud workspace was refused with “Daily API request limit exceeded” on its first call, while the same service worked from your computer. Render’s free plan also [shares addresses between customers](https://render.com/docs/outbound-ip-addresses) and [sleeps after 15 minutes](https://render.com/docs/free), taking about a minute to wake.
- **The US National Weather Service is a weak backup.** It is free, but it answers one place at a time and gave rain and snow mostly as 6-hour totals, which hide a bad hour.

## Gaps in the brief, and proposed answers

The first three change what the app recommends, so they are the ones to check. The rest are defaults to write in the README.

| Gap                                       | Proposed answer                                                                                                                                                                                                                                  |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Wind: sustained or gusts?                 | Score on sustained wind, the plain meaning of “wind”. Show gusts beside it, with a warning when the gust falls in a worse band. This matters: one live reading had 12.5 mph wind with 35.6 mph gusts, which is Low on one and High on the other. |
| No Travel is missing from the ranking     | Rank by fewest No Travel miles first, then the brief’s four rules in order. A route with any No Travel miles is marked “do not drive”. If all three have some, recommend none and say so, while still showing the least bad one.                 |
| “Balancing” risk and time                 | Follow the four rules strictly in order, so time only breaks ties. Show the cost in words, such as “1 h 40 min longer, avoids 60 Severe miles”.                                                                                                  |
| Values between bands (34.5 mph)           | Treat bands as continuous: 25 up to 35 is Moderate, 35 up to 45 is High, 45 up to 55 is Severe.                                                                                                                                                  |
| Values on a shared edge (0.25 in/hr rain) | The higher band wins, so 0.25 is High. Exactly 1.00 rain or 3.0 snow stays Severe, because the brief says No Travel is above those.                                                                                                              |
| Load limits                               | Strictly above 30,000 and 40,000 lb, as written. They change the wind level only.                                                                                                                                                                |
| Several conditions at once                | A checkpoint takes the worst of its wind, rain and snow levels.                                                                                                                                                                                  |
| Miles at each risk level                  | Each checkpoint covers the road halfway to its neighbours, so the levels always add up to the route length. Origin and destination are always checkpoints.                                                                                       |
| Average risk                              | Low 1 to No Travel 5, weighted by miles. Compare to two decimals, and miles to the nearest whole mile, so noise never decides a route.                                                                                                           |
| Fewer than 3 routes come back             | Add routes through a side waypoint. Keep one only if it shares at most 80% of its road with the others and takes at most 25% longer, loosened to 60% when needed. Label them “generated alternative”.                                            |
| Weather between forecast hours            | Wind is a reading on the hour, so interpolate it. Rain and snow are totals for the hour before, so use the hour that contains the arrival time.                                                                                                  |
| Trip runs past the forecast               | Open-Meteo gives 16 days. Refuse a departure whose arrival falls outside it, and refuse one in the past. Never score missing weather as Low.                                                                                                     |
| What 0 on the slider means                | The departure time, so a trip leaving in three days still has a useful heatmap.                                                                                                                                                                  |
| Time zones                                | Enter departure in the origin’s local time, store UTC, and show each ETA in the checkpoint’s own zone with its abbreviation.                                                                                                                     |
| Driver rest stops                         | ETAs assume non-stop driving, stated on screen. Legal rest breaks would shift ETAs on long trips, but the brief doesn’t ask for them.                                                                                                            |
| Load weight and truck weight              | Send the router the load plus an assumed 35,000 lb for the empty truck. Warn above 80,000 lb total.                                                                                                                                              |

## Design

_Diagram: Django scores the trip once, then the browser runs the slider alone (one trip request, from form to map)_

React, in the browser · Django, on the server\
Trip form · Places, departure, load, sampling distance\
Find 3 routes · Truck routes from the routing service · Side waypoints fill in when fewer come back\
Place checkpoints · Every 10, 25 or 50 miles · ETA from travel time along the route\
Score the weather · Forecast at each point for its ETA · Risk bands, then load rules\
Rank the routes · No Travel, Severe, High, average, time · With the reason in words\
Map and route cards · Routes, checkpoints, risk, ETAs, summaries · Shown first, before the heatmap loads\
Lay a grid over the corridor · A band around all three routes · At most 300 cells, larger on long trips\
Fetch every hour at once · Hours 0 to 48 for every cell, one response · Same cache and risk code as the checkpoints\
Heatmap and slider · Redraws one small canvas per step · No network calls while dragging

- **Risk rules live in one plain Python module** with no web or network code, so every threshold can be tested directly. Checkpoints and heatmap both use it.
- **Each outside service sits behind a small adapter.** Tests run on saved responses, and a service can be swapped without touching the rules.
- **Forecasts are cached for an hour by location**, and API keys stay on the server.
- **The heatmap is drawn from real values, not MapLibre’s built-in heatmap layer.** That layer colours by how [densely points pile up](https://maplibre.org/flutter-maplibre-gl/layers/heatmap/), so crowded checkpoints would look dangerous in calm weather.
- **The slider only repaints a small canvas** and blends between hours. React does not re-render the map, and the route lines are not rebuilt.

## Tasks in order

Tasks 1 to 3 remove the biggest unknowns before any real code. Tasks 5 and 6 can run side by side, and so can 9 and 10.

| #   | Task                                      | Needs   | Done when                                                                                                                         |
| --- | ----------------------------------------- | ------- | --------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Accounts: GitHub repo, TomTom key, server | You     | Claude can push to the repo, and the key is saved as a secret, not in code                                                        |
| 2   | Prove the routing                         | 1       | TomTom truck routes are recorded for the 7 test trips below, with how many come back for each. If it does badly, repeat with HERE |
| 3   | Deploy an empty Django and React app      | 1       | The public address loads over HTTPS, and Open-Meteo answers from that server without a limit error                                |
| 4   | Risk and ranking rules                    | None    | Tests pass for every band edge, both load limits, No Travel, ties, and three unsafe routes                                        |
| 5   | Routing and place search                  | 2       | Every test trip returns 3 distinct routes, including the ones that need generated alternatives                                    |
| 6   | Weather                                   | 3       | Tests cover units, the hour picked for rain and snow, time zones, missing data and the forecast limit                             |
| 7   | Checkpoints and ETAs                      | 5       | Spacing is right at 10, 25 and 50 miles, risk miles add up to route length, and the last ETA equals the route’s travel time       |
| 8   | Trip endpoint                             | 4, 6, 7 | One request returns routes, checkpoints, summaries and a recommendation with its reason. Bad input gets a clear message           |
| 9   | Form, map and route cards                 | 8       | All three routes, checkpoints, ETAs and risk levels show. Picking a card highlights its route. Works on a phone                   |
| 10  | Heatmap endpoint                          | 6, 7    | Hours 0 to 48 for the corridor arrive in one response, within the 300-cell cap                                                    |
| 11  | Heatmap and slider                        | 9, 10   | Dragging holds 60 frames a second on a laptop, makes no network calls, and colours match the checkpoints                          |
| 12  | Loading, error and empty states           | 9, 11   | Each outside service can fail without a blank screen or a false “Low”                                                             |
| 13  | Final check on the live site              | 12      | The 7 trips work on the public address, and one route’s risk miles match a hand calculation                                       |
| 14  | README                                    | 13      | Setup works from a fresh clone, and the choices above are listed                                                                  |
| 15  | Loom, 5 to 10 minutes                     | 14      | You record it from an outline: demo, rules, design, trade-offs                                                                    |

**Test trips:** Kansas City to St. Louis, Salt Lake City to Boise, Dallas to Atlanta, Denver to Chicago, Los Angeles to Chicago, New York to Los Angeles, Seattle to Miami.

**Proposed extras from the research:** a best-time-to-leave strip and a check that the pick survives a wrong forecast. Both start only after task 11 works, so they can’t put the required parts at risk.

## What is not confirmed yet

- How many truck routes TomTom returns on long trips. Task 2 answers this.
- Whether TomTom’s terms allow its routes on a non-TomTom map. The terms page would not load for me, so read it when you create the key.
- The 35,000 lb empty-truck weight is my assumption, not from the brief.

Service facts come from the pages linked above and from live calls on December 22, 2026.
