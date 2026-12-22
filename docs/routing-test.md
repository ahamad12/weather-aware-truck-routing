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
