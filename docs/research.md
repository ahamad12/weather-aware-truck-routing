# Research behind the recommendation logic

Keep the brief’s four ranking rules exactly as written, because that is what gets graded. Put the mathematics in how routes are found, how risk is measured, and how sure we are of the answer. Air navigation helps most with the last two: choosing when to leave, and testing whether a choice survives a wrong forecast.

## The proposed algorithm

### 1. Find three routes that are really different

A route counts as a proper alternative only if it passes three tests from [Abraham and colleagues at Microsoft Research](https://microsoft.com/en-us/research/wp-content/uploads/2010/01/alternativeSea2010.pdf): it shares little road with the others, has no pointless detours, and is not much longer than the best route.

```latex
\mathrm{share}(P, Q) \le 0.80, \qquad \mathrm{time}(P) \le (1 + \varepsilon)\, \mathrm{time}(P^{*}), \qquad P \text{ is a shortest path around its via point}
```

The paper uses ε = 0.25. We start there, and loosen it to 0.40 and then 0.60 only when three routes can’t be found. When a side waypoint causes a detour, we move it onto the shorter road and try again.

### 2. Measure risk where and when the truck is there

The truck reaches mile x at time τ(x), so each mile is scored on the forecast for that moment. Miles at each level k are:

```latex
M_k(P) = \int_0^{L} \mathbf{1}\big[\, \ell(x, \tau(x), W) = k \,\big]\, dx \;\approx\; \sum_i w_i\, \mathbf{1}[\ell_i = k], \qquad \sum_i w_i = L
```

Here ℓ is the brief’s risk level for load W, and each checkpoint’s weight w is half the distance to each neighbour. [Akgün and colleagues](https://researchconnect.buffalo.edu/en/publications/routing-of-a-hazmat-truck-in-the-presence-of-weather-systems/) use the same idea of road risk that changes as weather moves, for trucks carrying hazardous goods.

### 3. Rank in strict order

```latex
P_{\text{best}} = \operatorname*{lex\,min}_{P}\; \big( M_{\text{No Travel}},\; M_{\text{Severe}},\; M_{\text{High}},\; \bar{\ell},\; T \big)
```

This is called lexicographic ordering: a lower rule is only used when everything above it ties. Recent work on [safety-first path planning](https://arxiv.org/pdf/2512.12761) uses it to put safety strictly before cost. It is the brief’s own list, with No Travel added on top. A weighted score would be a mistake here, because enough saved time could then buy back Severe miles.

### 4. From aviation: when should the truck leave?

MIT’s [Route Availability Planning Tool](https://archive.ll.mit.edu/publications/technotes/RAPT.html) shows air traffic managers a grid of departure times, coloured by whether storms block each route. We can do the same for the truck: rescore all three routes for later departures and show a strip of colours.

```latex
t^{*} = \operatorname*{lex\,min}_{t \,\in\, [t_0,\, t_0 + 24\,\text{h}]}\; \min_{P}\; \big( M_{\text{No Travel}},\; M_{\text{Severe}},\; M_{\text{High}},\; \bar{\ell},\; t - t_0 \big)
```

It uses the same checkpoints and just a longer stretch of forecast. [Toumazis and Kwon](https://digitalcommons.usf.edu/egs_facpub/29) choose route and departure time together in the same way for hazardous cargo.

### 5. From aviation: does the answer hold if the forecast is off?

Flight planners test a path against [many versions of the storm forecast](https://infoscience.epfl.ch/record/290263/files/1-s2.0-S0968090X2100245X-main.pdf). A cheap version for us is to shift arrival times by up to an hour, vary speed by 5 to 10%, and rank again. The app then says “this route wins in 18 of 20 cases”.

## Does it work?

I ran steps 1 to 5 in a small prototype. The roads are real car routes from OSRM. The storm is invented, because the weather service refuses my workspace, so these results test the logic and not real safety.

**Three routes, all five trips.** The basic side-waypoint method fails the quality tests on short trips. Moving the waypoint fixes it.

| Trip                     | Basic method | With waypoint repair | Slowest of the three |
| ------------------------ | ------------ | -------------------- | -------------------- |
| Kansas City to St. Louis | 1            | 3                    | 37% longer           |
| Salt Lake City to Boise  | 2            | 3                    | 43% longer           |
| Dallas to Atlanta        | 2            | 3                    | 6% longer            |
| Denver to Chicago        | 3            | Not needed           | 12% longer           |
| Seattle to Miami         | 3            | Not needed           | 5% longer            |

No two chosen routes share more than 78% of their road.

**Ranking and departure, Dallas to Atlanta, 42,000 lb.** Leaving at hour 0, the fastest route crosses 140 No Travel and 80 Severe miles. The winner avoids all of them for 0.8 hours more. Leaving at hour 9, every route is bad: the best still has 20 No Travel miles. Leaving at hour 15 clears both. A driver would want to see that.

**Sampling distance.** I compared each spacing with checking every mile, over 96 cases. Sampling every 10 or 25 miles picked the same route every time; 50 miles picked it 94 times.

## What the wind research says about the brief

**The brief’s load rule runs opposite to the evidence on rollover.** It is stricter on heavy loads, but light trucks blow over more easily. In Wyoming crashes, overturned loaded trucks met an average wind of 51 mph, and empty ones only 38 mph ([WYDOT review, citing Young 2010](https://dot.state.wy.us/files/live/sites/wydot/files/shared/Planning/Research/RS06219_Blowover.pdf)).

- **Follow the brief anyway.** Then add a plain warning for light loads in strong wind, and mention it in your Loom. It shows you questioned the rule without breaking it.
- **Gusts are what tip trucks.** [Baker and Soper](https://research.birmingham.ac.uk/files/56018864/Baker_and_Soper_Calculation_of_the_overturning_wind_speed_of_large_road_vehicles_ICEproceedings.pdf) tie overturning to gusts of 1 to 3 seconds. Their formula, for a UK articulated lorry at 65 mph, gives a tipping gust near 61 mph empty and 107 mph laden. That supports the gust warning in the plan.
- **Rain and snow raise crash risk too.** A [2008 review of studies](<https://pcb.illinois.gov/documents/dsweb/Get/Document-98421/Appendix%2038%20-%20Qui-Nixon%20(2008)%20Effects%20of%20Adverse%20WEather%20on%20Crashes%20(Weather%20Meta%20Analysis%202008).PDF>) found crash rates up 71% in rain and 84% in snow. [US radar data](https://pmc.ncbi.nlm.nih.gov/articles/PMC10248718) put fatal crash risk at 1.29 times normal in light precipitation and 2.46 times in heavy.

## Good ideas to leave out

| Idea                                             | Where it comes from                                                                                                                                                                            | Why not here                                                                                   |
| ------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| Planning any path through open space             | [Thunderstorm avoidance by dynamic programming](https://arxiv.org/pdf/1806.02396) and [random search trees](https://infoscience.epfl.ch/record/290263/files/1-s2.0-S0968090X2100245X-main.pdf) | Aircraft can fly anywhere; trucks need roads, and the brief says not to build a routing engine |
| Learned chance that a pilot turns away           | [MIT weather avoidance model](https://archive.ll.mit.edu/mission/aviation/publications/publication-files/ms-papers/Matthews_2010_ATIO_MS-46760_WW-26438.pdf)                                   | Needs thousands of recorded trips; the brief gives the thresholds                              |
| Averaging only the worst part of the trip (CVaR) | [Toumazis and Kwon](https://comet.kaist.ac.kr/papers/toumazis2013trc.pdf)                                                                                                                      | Ranking on it would override the brief’s order                                                 |
| Full ensemble forecasts                          | [Open-Meteo ensembles](https://open-meteo.com/en/docs/ensemble-api), 31 or more versions of each forecast                                                                                      | Far more data for the weather limits. Step 5 gives much of the benefit                         |
| Rerouting on the way                             | [NASA Dynamic Weather Routes](https://ntrs.nasa.gov/citations/20110023242)                                                                                                                     | Useful in real life, but the brief plans a trip before departure                               |

I read the open pages linked here. For Akgün, for Alrejjal and for Toumazis and Kwon’s journal version, that was the abstract only. [Alrejjal and Ksaibati](https://doaj.org/article/c7c9d0e52390496d8b02b17d9c79642b) also found rollover 76% more likely in 40 mph wind than in 20 mph.
