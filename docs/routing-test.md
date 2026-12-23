# TomTom routing test (task 2 of the plan)

Run on December 23, 2026: one request per trip, truck mode, 70,000 lb gross (35,000 lb load plus
35,000 lb truck), 22 x 2.6 x 4.11 m, `maxAlternatives=5`, traffic off. "Distinct" applies R8:
at most 80% shared road with every other kept route, and at most 25%, 40% or 60% longer than the
fastest. Shared road is measured approximately, to within a few hundred metres.

| Trip                     | Returned | Distinct at 25% | at 40% | at 60% | Response | Time taken |
| ------------------------ | -------- | --------------- | ------ | ------ | -------- | ---------- |
| Kansas City to St. Louis | 6        | 1               | 2      | 3      | 1.2 MB   | 3 s        |
| Salt Lake City to Boise  | 6        | 2               | 3      | 3      | 1.4 MB   | 2 s        |
| Dallas to Atlanta        | 6        | 3               | 3      | 3      | 3.0 MB   | 6 s        |
| Denver to Chicago        | 5        | 2               | 3      | 3      | 3.2 MB   | 14 s       |
| Los Angeles to Chicago   | 4        | 2               | 3      | 3      | 4.9 MB   | 23 s       |
| New York to Los Angeles  | 2        | 2               | 2      | 2      | 3.4 MB   | 9 s        |
| Seattle to Miami         | 6        | 3               | 3      | 3      | 12.8 MB  | 25 s       |

## What this means

- TomTom is good enough; HERE is not needed for now.
- 6 of 7 trips reach 3 distinct routes once the time limit loosens (R8). New York to Los Angeles
  returns only 2, so generating a route through a side waypoint is still required.
- Responses include travel time along the route (`progress`), so ETAs need no constant-speed
  assumption.
- Long trips are slow and large: up to 25 s and 57,000 points per route. The planner should
  simplify geometry early, the screen needs a clear progress message, and asking for fewer
  alternatives is worth measuring.

## Route selection on the 7 trips (task 5)

Run on December 23, 2026 with `python manage.py try_routes`, which calls `find_routes` against live TomTom
(same truck and 70,000 lb as above). The time limit loosens 25%, 40%, 60% on TomTom's own routes first;
side-waypoint routes are requested only if that leaves fewer than 3. "Most shared road" is the highest
share between any two kept routes, in either direction, within 150 m (the limit is 80%).

| Trip                     | Routes | Generated | Extra time vs fastest | Most shared road | Requests | Time |
| ------------------------ | ------ | --------- | --------------------- | ---------------- | -------- | ---- |
| Kansas City to St. Louis | 3      | 0         | 33%, 52%              | 41%              | 1        | 3 s  |
| Salt Lake City to Boise  | 3      | 0         | 17%, 36%              | 72%              | 1        | 4 s  |
| Dallas to Atlanta        | 3      | 0         | 12%, 21%              | 65%              | 1        | 8 s  |
| Denver to Chicago        | 3      | 1         | 14%, 14%              | 51%              | 3        | 11 s |
| Los Angeles to Chicago   | 3      | 0         | 7%, 26%               | 4%               | 1        | 24 s |
| New York to Los Angeles  | 3      | 1         | 3%, 4%                | 51%              | 3        | 17 s |
| Seattle to Miami         | 3      | 0         | 5%, 6%                | 39%              | 1        | 29 s |

- Every trip reaches 3 distinct routes. New York to Los Angeles, where TomTom returns only 2, gets its
  third from one side waypoint, and so does Denver to Chicago.
- 5 of 7 trips need a single TomTom request. The other two need 3, so generation costs 2 extra requests
  and about 6 to 9 seconds at most here.
- Kansas City to St. Louis only gets 3 routes by loosening to 60% (the second is 33% longer, the third 52%).
  Short trips have few real alternatives, which matches the earlier research.

## Whole trips, live (task 8)

Run on December 23, 2026 with `python manage.py try_trip`, which plans a trip through every step
with live TomTom and Open-Meteo (35,000 lb load, 25 mile checkpoints, leaving 06:00 local the next
day, or 3 days on for Seattle to Miami). Forecast weather was calm everywhere, so every mile was Low.

| Trip                     | Routes | Generated | Checkpoints   | Time |
| ------------------------ | ------ | --------- | ------------- | ---- |
| Kansas City to St. Louis | 3      | 0         | 11, 13, 15    | 8 s  |
| Denver to Chicago        | 3      | 1         | 42, 48, 48    | 16 s |
| Seattle to Miami         | 3      | 0         | 136, 144, 144 | 46 s |

Also checked against a running server with curl: a trip planned with `POST /api/trips` and opened
with `GET /api/trips/{id}` gave byte-identical bodies; a past departure gave 400 with the field
named; a malformed id gave 404; the seventh request in a minute gave 429 `too_many_requests`.
Ranking under bad weather is covered by the tests with fake forecasts, not by this live run.
