# Main screen

One screen. The driver sees which route to take, why, and where the bad weather is.

## Layout

| Area                                   | Desktop                         | Phone                   |
| -------------------------------------- | ------------------------------- | ----------------------- |
| Trip form, recommendation, route cards | Left panel, 380 px, scrolls     | Below the map           |
| Map                                    | Fills the rest                  | Top half, stays in view |
| Heatmap controls                       | Bar along the bottom of the map | Same, under the map     |

After a trip is planned, the form folds to one line with an Edit button.

## Parts

- **Form:** origin and destination with suggestions, departure, load, and 10 / 25 / 50 miles as three buttons.
- **Recommendation:** route name, time, distance and the reason. When no route is safe it turns into a "Do not drive" warning.
- **Route card:** rank, time, distance, a bar of miles by risk level, miles of Severe and No Travel in words, and a "Generated" label where it applies. Selecting a card selects the route on the map, and the reverse.
- **Checkpoint popup:** mile, ETA in local time, level, wind, gusts, rain and snow, what set the level, and any gust or light-load warning.
- **Heatmap bar:** slider for hours 0 to 48 with the date and time it stands for, a play button, and Risk / Wind / Rain / Snow.
- **Footer note:** "ETAs assume non-stop driving."

## Risk colours

Colour is never the only signal: the level name is always beside it or in the popup.

| Level     | Colour    |
| --------- | --------- |
| Low       | `#2E9E5B` |
| Moderate  | `#E3B505` |
| High      | `#F07F13` |
| Severe    | `#D7263D` |
| No Travel | `#5B1A8B` |

## Map layers, bottom to top

1. Base map
2. Heatmap: one small canvas image, repainted as the slider moves
3. Unselected routes: grey, thinner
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
