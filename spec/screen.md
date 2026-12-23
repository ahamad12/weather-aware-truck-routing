# Main screen

One screen. The driver sees which route to take, why, and where the bad weather is.

## Layout

| Area                                   | Desktop and tablet                                                | Phone                  |
| -------------------------------------- | ----------------------------------------------------------------- | ---------------------- |
| Map                                    | Fills the window                                                  | Top 40%, stays in view |
| Heatmap controls                       | Floating along the bottom of the map                              | Under the map          |
| Trip form, recommendation, route cards | Separate cards floating on the left, 380 px (tablet 320), scrolls | Below the controls     |

Routes, popups and messages keep clear of the floating panels.

So the screen explains itself: origin and destination carry the map's A and B marks; the recommendation reads "Take Route N" with drive time, distance and arrival; each route says how much longer it is than the fastest; the time bar names what its colours mean and what the lines and dots are. The checkpoint list is grouped into stretches of road at the same level. The map draws every checkpoint of every route at every zoom, so risk can be compared without selecting; a popup names its route. Pointing at (or tapping) a square of the heatmap shows its forecast; a strip over the time labels shows the worst risk at every hour; pointing at a route in the list outlines it in teal; a button brings the whole trip back into view.

After a trip is planned, the form folds to one line with an Edit button.

## Parts

- **Form:** origin and destination with suggestions, departure (a date from a calendar and a time in half hours), load, and 10 / 25 / 50 miles as three buttons.
- **Recommendation:** route name, time, distance and the reason. When no route is safe it turns into a "Do not drive" warning.
- **Route card:** rank, time, distance, a bar of miles by risk level, miles of Severe and No Travel in words, and a "Generated" label where it applies. Selecting a card selects the route on the map, and the reverse.
- **Checkpoint popup:** mile, ETA in local time, level, wind, gusts, rain and snow, what set the level, and any gust or light-load warning.
- **Heatmap bar:** slider for hours 0 to 48 with the date and time it stands for, a play button, and Risk / Wind / Rain / Snow.
- **Footer note:** "ETAs assume non-stop driving."

## Risk colours

Colour is never the only signal: the level name is always beside it or in the popup. The screen is
dark, so Severe and No Travel are light enough to be seen on navy.

| Level     | Colour    |
| --------- | --------- |
| Low       | `#2E9E5B` |
| Moderate  | `#E3B505` |
| High      | `#F07F13` |
| Severe    | `#E5384F` |
| No Travel | `#B57BE8` |

## Map layers, bottom to top

1. Base map: dark, recoloured navy
2. Heatmap: one small canvas image of separate rounded squares, calm ones faint, repainted as the slider moves
3. Unselected routes: coloured by risk, thinner and dimmer, with small checkpoint dots
4. Selected route: coloured by risk along its length
5. Checkpoints of the selected route
6. Origin and destination
7. Place names from the base map

The heatmap is drawn from the actual cell values. MapLibre's own heatmap layer colours by how close points are, which would show the wrong risk.

## States

| State                  | What shows                                                                    |
| ---------------------- | ----------------------------------------------------------------------------- |
| Start                  | Form and a map of the lower 48 states                                         |
| Planning               | The form is locked and a progress message shows. The old result stays, dimmed |
| Heatmap loading        | Routes are usable; the slider is disabled                                     |
| Input problem          | The message sits beside the field it is about                                 |
| Service down           | What failed, with Retry. The form keeps its values                            |
| Fewer than 3 routes    | The routes found, and a note                                                  |
| No safe route          | "Do not drive", with the routes still ranked                                  |
| Offline or unreachable | The server could not be reached, with Retry. Nothing waits for ever           |
| Server fault           | The server had a problem, with Retry                                          |
| Heatmap fails          | A message and Retry under the map; routes and recommendation stay             |
| Background map fails   | Routes and weather on a plain background, a note, and Retry                   |
| No map in the browser  | A note; routes, risk and checkpoints are still listed                         |

## Accessibility

Everything works by keyboard. The slider moves an hour with the arrow keys and announces its time. Text contrast is at least 4.5 to 1.
