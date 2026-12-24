# Requirements

"Brief" marks a rule from the assessment. "Default" marks our own choice where the brief is silent.

## Trip input

| #   | Requirement                                                                                                                                       | From                             |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------- |
| R1  | The driver enters origin, destination, departure date and time, and load weight in pounds                                                         | Brief                            |
| R2  | The driver picks a checkpoint distance of 10, 25 or 50 miles. 25 is preselected                                                                   | Brief; preselection is a default |
| R3  | Origin and destination are chosen from suggestions, so each has exact coordinates. Both are in the lower 48 states                                | Default                          |
| R4  | Departure is in the origin's local time and is stored in UTC. A time skipped by a clock change is refused; a repeated time uses the first         | Default                          |
| R5  | A past departure is refused, and so is a trip that arrives after the 16-day forecast ends                                                         | Default                          |
| R6  | Load is 0 to 80,000 lb. The routing service gets load plus 35,000 lb for the empty truck. Above 80,000 lb in total, the app warns but still plans | Default                          |

## Routes

| #   | Requirement                                                                                                                                                                                                                                                                                                                                                                                                                                                              | From                              |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------- |
| R7  | Each trip has 3 routes from a routing service, using truck size and weight                                                                                                                                                                                                                                                                                                                                                                                               | Brief; truck profile is a default |
| R8  | A route is kept if it shares at most 80% of its road with every other kept route and takes at most 25% longer than the fastest. If fewer than 3 qualify, that time limit loosens to 40%, then 60%, on the routing service's own routes. Only if there are still fewer than 3 does the app generate more through side waypoints, judged by the same tests. If that is still not enough, routes sharing up to 90%, then 95%, of their road are added to those already kept | Default                           |
| R9  | A generated route is labelled. If 3 still can't be found, the app shows what it has and says so                                                                                                                                                                                                                                                                                                                                                                          | Default                           |

## Checkpoints and weather

| #   | Requirement                                                                                                                                                                                            | From                              |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------- |
| R10 | Checkpoints sit at mile 0, then every chosen distance, then at the destination. Each has an ETA from the travel time along the route, without rest stops                                               | Brief; no rest stops is a default |
| R11 | Weather is the forecast for that place at that ETA. Wind is interpolated between hours. Gusts, rain and snow use the forecast hour that contains the ETA. A gap in the forecast is handled as R19 says | Brief; hour choice is a default   |
| R36 | If any checkpoint's weather is an estimate under R19, the trip carries the notice `weather_estimated`, so the driver knows some risk levels are not the exact forecast                                 | Default                           |

## Risk

| #   | Requirement                                                                                                                                                                                                                                                                                          | From    |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- |
| R12 | Wind: Moderate from 25 mph, High from 35, Severe from 45, No Travel from 55                                                                                                                                                                                                                          | Brief   |
| R13 | Rain in inches an hour: Moderate from 0.10, High from 0.25, Severe from 0.50, No Travel above 1.00                                                                                                                                                                                                   | Brief   |
| R14 | Snow in inches an hour: Moderate from 0.5, High from 1.0, Severe from 2.0, No Travel above 3.0                                                                                                                                                                                                       | Brief   |
| R15 | Severe wind with a load above 30,000 lb becomes No Travel                                                                                                                                                                                                                                            | Brief   |
| R16 | High wind with a load above 40,000 lb becomes Severe                                                                                                                                                                                                                                                 | Brief   |
| R17 | A checkpoint's level is the worst of its wind, rain and snow levels                                                                                                                                                                                                                                  | Default |
| R18 | Sustained wind sets the wind level. A gust in a worse band only adds a warning                                                                                                                                                                                                                       | Default |
| R19 | Missing or invalid weather is never scored as Low. A gap is handled in this order: fetch the place again; fill a gap of up to 2 hours with the worse of the real hours either side; use the nearest neighbouring 0.1 degree cell. If none of that gives weather, the trip fails with a clear message | Default |
| R35 | A load of 10,000 lb or less in wind or gusts of 35 mph or more adds a warning and does not change the level                                                                                                                                                                                          | Default |

## Ranking

| #   | Requirement                                                                                                                                                                                        | From                                |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------- |
| R20 | Each checkpoint covers the road halfway to its neighbours, so miles by level add up to the route length                                                                                            | Default                             |
| R37 | When every route's destination has the same Moderate, High or Severe level, the destination checkpoint's share of the road is shown but not compared, so route length alone cannot pick the winner | Default                             |
| R21 | Routes compare by fewest No Travel miles, then fewest Severe miles, fewest High miles, lowest average risk, shortest time                                                                          | Brief; No Travel first is a default |
| R22 | Miles compare to the nearest mile and average risk to three decimals. Any No Travel stretch still counts, however short                                                                            | Default                             |
| R23 | Average risk is weighted by miles, from 1 (Low) to 5 (No Travel)                                                                                                                                   | Default                             |
| R24 | If every route has No Travel miles, none is recommended                                                                                                                                            | Default                             |
| R25 | The recommendation gives its reason in words, with the extra time against the fastest route                                                                                                        | Default                             |

## Map and heatmap

| #   | Requirement                                                                                                    | From                       |
| --- | -------------------------------------------------------------------------------------------------------------- | -------------------------- |
| R26 | The map shows all routes, checkpoints, risk levels and ETAs. Each route has a summary                          | Brief                      |
| R27 | ETAs show in the checkpoint's own time zone, with its abbreviation                                             | Default                    |
| R28 | A heatmap covers the corridor around all routes, with a slider for hours 0 to 48. Hour 0 is departure          | Brief; hour 0 is a default |
| R29 | The heatmap can show risk, wind, rain or snow. Risk uses the trip's load and the same rules as the checkpoints | Default                    |
| R30 | All 49 hours load in one response. Dragging the slider makes no network calls                                  | Default                    |
| R31 | Dragging holds 60 frames a second on a laptop, measured on the longest test trip                               | Default                    |
| R32 | A cell with no forecast is left clear, never coloured Low                                                      | Default                    |

## Failures

| #   | Requirement                                                                                                              | From    |
| --- | ------------------------------------------------------------------------------------------------------------------------ | ------- |
| R33 | If routing, weather or place search is down, the app names what failed and offers a retry. The form keeps what was typed | Default |
| R34 | If only the heatmap fails, routes and the recommendation still show                                                      | Default |

## Not included

Driver rest breaks, rerouting on the way, user accounts, live traffic, and routes outside the lower 48 states.
