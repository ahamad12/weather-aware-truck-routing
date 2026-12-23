import pytest

from safety.ranking import RouteSummary, ScoredCheckpoint, recommend, summarise_route
from safety.risk import RiskLevel

LOW, MODERATE, HIGH, SEVERE, NO_TRAVEL = RiskLevel


def route(route_id, minutes=600, **miles):
    """A 500-mile route; any miles not given are Low."""
    by_level = {level: float(miles.get(level.name.lower(), 0)) for level in RiskLevel}
    by_level[LOW] = 500 - sum(by_level.values())
    return RouteSummary(route_id, minutes, by_level)


def seattle_to_miami():
    """Two real routes: "good" has 20 fewer Moderate miles but takes 3 minutes longer."""
    return [
        RouteSummary(route_id, minutes, dict.fromkeys(RiskLevel, 0.0) | {LOW: low, MODERATE: mod})
        for route_id, minutes, low, mod in (("bad", 3300, 3499, 50), ("good", 3303, 3523, 30))
    ]


def order(*routes):
    return [r.route_id for r in recommend(routes).ranked]


class TestSummariseRoute:
    def test_each_checkpoint_covers_half_the_gap_to_its_neighbours(self):
        points = [(0, LOW), (10, SEVERE), (20, LOW), (24, HIGH)]
        summary = summarise_route("a", 30, [ScoredCheckpoint(*p) for p in points])
        assert summary.miles_by_level == {
            LOW: 5 + 7,
            MODERATE: 0,
            HIGH: 2,
            SEVERE: 10,
            NO_TRAVEL: 0,
        }
        assert summary.total_miles == 24

    def test_average_risk_is_weighted_by_miles(self):
        assert route("a", severe=125).average_risk == pytest.approx(1.75)

    @pytest.mark.parametrize("miles", [[], [0], [5, 10], [0, 10, 10], [0, 20, 10]])
    def test_bad_checkpoints_are_refused(self, miles):
        with pytest.raises(ValueError):
            summarise_route("a", 30, [ScoredCheckpoint(m, LOW) for m in miles])


class TestRankingOrder:
    """In each pair, "good" wins one rule and loses every rule below it."""

    def test_no_travel_comes_before_severe(self):
        assert order(route("bad", 500, no_travel=1), route("good", 900, severe=400)) == [
            "good",
            "bad",
        ]

    def test_fewest_severe_miles(self):
        assert order(route("bad", 500, severe=11), route("good", 900, severe=10, high=400)) == [
            "good",
            "bad",
        ]

    def test_fewest_high_miles(self):
        bad = route("bad", 500, severe=10, high=21)
        good = route("good", 900, severe=10, high=20, moderate=400)
        assert order(bad, good) == ["good", "bad"]

    def test_lowest_average_risk(self):
        assert order(route("bad", 500, moderate=100), route("good", 900, moderate=50)) == [
            "good",
            "bad",
        ]

    def test_a_few_moderate_miles_decide_on_a_long_trip(self):
        """Seattle to Miami: 1.014 against 1.008, which two decimals would call a tie."""
        assert order(*seattle_to_miami()) == ["good", "bad"]

    def test_average_risk_differences_under_a_thousandth_do_not_decide(self):
        assert order(route("bad", 601), route("good", 600, moderate=0.2)) == ["good", "bad"]

    def test_shortest_time(self):
        assert order(route("bad", 601), route("good", 600)) == ["good", "bad"]

    def test_fewest_no_travel_miles_when_none_is_safe(self):
        assert order(
            route("bad", 500, no_travel=20), route("good", 900, no_travel=10, severe=400)
        ) == ["good", "bad"]

    def test_miles_that_round_the_same_leave_it_to_average_risk(self):
        bad = route("bad", 500, severe=9.8, moderate=50)
        good = route("good", 900, severe=10.2)
        assert order(bad, good) == ["good", "bad"]

    def test_a_tiny_no_travel_stretch_still_counts(self):
        assert order(route("bad", 500, no_travel=0.2), route("good", 900)) == ["good", "bad"]

    def test_full_ties_do_not_depend_on_input_order(self):
        assert order(route("a"), route("b")) == order(route("b"), route("a")) == ["a", "b"]


class TestRecommendation:
    def test_no_route_is_recommended_when_all_are_unsafe(self):
        result = recommend([route(i, no_travel=n) for i, n in (("a", 30), ("b", 10), ("c", 20))])
        assert result.recommended is None
        assert [r.route_id for r in result.ranked] == ["b", "c", "a"]
        assert "Do not drive" in result.reason

    @pytest.mark.parametrize(
        ("fastest", "best", "reason"),
        [
            (
                {"severe": 60},
                {},
                "1 h 40 min longer than the fastest route, but avoids 60 Severe miles.",
            ),
            ({"high": 1}, {}, "1 h 40 min longer than the fastest route, but avoids 1 High mile."),
            (
                {"no_travel": 0.2},
                {"severe": 50},
                "1 h 40 min longer than the fastest route, but avoids 1 No Travel mile.",
            ),
            (
                {"moderate": 90},
                {},
                "1 h 40 min longer than the fastest route, but avoids 90 Moderate miles.",
            ),
        ],
    )
    def test_reason_states_the_time_cost_and_the_benefit(self, fastest, best, reason):
        result = recommend([route("fast", 600, **fastest), route("safe", 700, **best)])
        assert result.recommended.route_id == "safe"
        assert result.reason == reason

    def test_reason_names_the_moderate_miles_when_average_risk_decides(self):
        assert (
            recommend(seattle_to_miami()).reason
            == "3 min longer than the fastest route, but avoids 20 Moderate miles."
        )

    def test_reason_claims_no_avoided_miles_when_there_are_none(self):
        """A longer route can have the same Moderate miles and still a lower average."""
        fast = route("fast", 600, moderate=100)
        longer = RouteSummary("safe", 700, fast.miles_by_level | {LOW: 600.0})
        assert (
            recommend([fast, longer]).reason
            == "1 h 40 min longer than the fastest route, but has a lower average risk"
            " (1.143 against 1.200"
            " of 5)."
        )

    def test_reason_when_the_best_route_is_also_fastest(self):
        result = recommend([route("a", 600), route("b", 700, high=20)])
        assert result.recommended.route_id == "a"
        assert result.reason == "Lowest weather risk, and no other route is faster."

    def test_reason_describes_the_rule_that_decided_not_a_lower_one(self):
        """Severe miles decide, though the winner has far more High miles and a worse average."""
        result = recommend(
            [route("fast", 600, severe=11, moderate=50), route("safe", 700, severe=10, high=400)]
        )
        assert (
            result.reason == "1 h 40 min longer than the fastest route, but avoids 1 Severe mile."
        )

    def test_reason_for_a_difference_under_a_minute(self):
        result = recommend([route("fast", 600, severe=20), route("safe", 600.4)])
        assert result.reason.startswith("Less than a minute longer than the fastest route")

    def test_reason_says_when_routes_tie(self):
        result = recommend([route("a", 600), route("b", 600)])
        assert result.reason == "Tied for the lowest weather risk, and no other route is faster."

    def test_reason_when_there_is_only_one_route(self):
        assert recommend([route("a")]).reason == "This is the only route found."

    @pytest.mark.parametrize("interval", [25, 50])
    def test_the_same_weather_at_the_destination_does_not_pick_the_winner(self, interval):
        """520 and 551 miles leave different distances after the last whole interval."""

        def into_the_storm(route_id, minutes, length):
            miles = [*range(0, length, interval), length]
            points = [ScoredCheckpoint(m, SEVERE if m == length else LOW) for m in miles]
            return summarise_route(route_id, minutes, points)

        result = recommend([into_the_storm("short", 600, 520), into_the_storm("long", 680, 551)])

        assert result.recommended.route_id == "short"
        assert "left out of the comparison" in result.reason
        # The miles shown are unchanged.
        assert result.recommended.miles_by_level[SEVERE] == 10

    def test_no_routes_is_an_error(self):
        with pytest.raises(ValueError):
            recommend([])
