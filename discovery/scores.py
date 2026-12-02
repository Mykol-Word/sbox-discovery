import math

Z = 1.96


# lower bound of the 95% wilson interval for the share of positive votes
def wilson(up, down, z=Z):
    n = up + down
    if n == 0:
        return 0.0
    p = up / n
    centre = p + z * z / (2 * n)
    spread = z * math.sqrt((p * (1 - p) + z * z / (4 * n)) / n)
    return (centre - spread) / (1 + z * z / n)


# ratio pulled toward a prior mean by weight pseudo observations
def smoothed(hits, total, prior, weight):
    return (hits + prior * weight) / (total + weight)


# growth of a counter between a baseline and now, never negative
def gain(current, baseline):
    return max(current - baseline, 0)


# how much the last day outpaces the daily average of the six days before it (the day is inside the week)
def momentum(day, week, smoothing=1.0):
    return (day + smoothing) / (gain(week, day) / 6 + smoothing)


# spike score: size counts a little, acceleration counts a lot
def trending(day, week):
    return math.log1p(day) * min(momentum(day, week), 4.0) ** 2


# this week's daily playtime relative to the game's own lifetime daily average; near 1 for games under a week old
def growth(hours_7d, hours_total, age_days, smoothing=1.0):
    recent = hours_7d / max(min(age_days, 7), 1)
    lifetime = hours_total / max(age_days, 1)
    return (recent + smoothing) / (lifetime + smoothing)


# rising score: modest weight on size, most weight on speeding up compared to itself
def rising(hours_7d, hours_total, age_days):
    return math.log1p(hours_7d) * min(max(growth(hours_7d, hours_total, age_days), 0.5), 3.0)


# anti slop score in 0..1 from rating, retention and presentation
def quality(rating, retention, has_description, has_preview):
    return 0.45 * rating + 0.35 * retention + 0.1 * has_description + 0.1 * has_preview


# fraction of values strictly below each value, keyed like the input
def percentiles(values):
    ordered = sorted(values.values())
    n = max(len(ordered) - 1, 1)
    ranks = {}
    for i, v in enumerate(ordered):
        ranks.setdefault(v, i)
    return {k: ranks[v] / n for k, v in values.items()}
