# Trend scoring (v1)

Implemented in `app.compute_trends()` (migration 000010). It runs hourly at :40 UTC via pg_cron, after the
collectors. Every stored score keeps its parts in `components`, so the app can explain it. Settings live in
`scoring_settings` (per owner). The defaults are listed below.

## Item score (0–100), table `item_scores`

| Input | Definition |
|---|---|
| Metric | `views` for videos, shorts and clips; `live_viewers` for livestreams |
| Velocity | Change per hour between the last two snapshots at least 20 min apart (`basis = interval`). With only one snapshot, a non-live item falls back to total ÷ hours since publish (`basis = lifetime`). Livestreams with one snapshot have no velocity. |
| Regression | A cumulative counter that goes down gets no velocity, and a `metric_regression` data-quality flag is raised. Source values are never edited. |
| Relative velocity (z) | Signed `ln(1+|v|)` compared with the median and MAD of items in the same platform + content type + basis: `z = (x − median) / (1.4826 · MAD)`. If the group has fewer than `min_group` (8) items, z is null. |
| Acceleration | Velocity of the last interval minus velocity of the one before it (needs 3 snapshots) |
| Size percentile | Percentile rank of the latest metric within platform + content type |
| Engagement rate | (likes + comments + shares) ÷ views, only when views > 0 and likes are reported; otherwise not calculable (null) |

Score = weighted mean of the available components; missing components are dropped and the weights re-normalised:
- velocity component = `100 / (1 + e^(−z))` (z = 0 → 50, z = 2 → 88), weight 0.6
- size component = 100 × size percentile, weight 0.25
- engagement component = 100 × engagement percentile, weight 0.15

Setting `item_weights` overrides the weights.

### Stage (setting `stage_thresholds`)
- **Established:** size percentile ≥ 0.8 and z ≥ −0.5 (large and not declining)
- **Early-stage:** size percentile ≤ 0.4 and z ≥ 2.5 (small but growing much faster than its peers)
- **Emerging:** z ≥ 1.5 otherwise
- No stage when none of the above apply.

### Confidence
- **Insufficient:** no velocity
- **Low:** lifetime basis, z not calculable, or only 2 snapshots in 48 h
- **Moderate:** 3 snapshots in 48 h
- **High:** 4 or more snapshots in 48 h

## Topics, tables `topics`, `topic_items`, `topic_observations`
v1 topics are hashtags on a single platform. Each one needs at least 3 scored items from at least 2 creators in
this run. Generic tags in `topic_stop_tags` are ignored (shorts, viral, fyp, language tags and so on).
Topic score = 0.6 × mean of its top 3 item scores + 0.25 × source diversity (`100·ln(1+creators)/ln(21)`, capped at 100)
+ 0.15 × freshness (share of items first seen in the last 24 h). Stage = the most common stage among its items.
Topics with no active run for 72 h become dormant. Cross-platform matching (embeddings + AI) comes in Step 7,
and tag overlap alone never merges platforms.

## Genres
Each item gets a genre from `genre_rules` (YouTube category id or Twitch game name, with a per-platform default),
stored as method `rule` with confidence 0.6, until AI classification is added. Genre popularity = sum of this
run's item scores ÷ 100 for the genre's items, stored in `genre_observations`. The genre filter is ordered by
`genre_popularity_latest`.

## Retention
`item_scores` are kept 14 days. Topic and genre observations are kept 90 days.

## Creator score (migration 000013)
Hourly at :45 (`app.compute_creator_scores`). Inputs: subscriber snapshots in `creator_observations` (YouTube `channels.list`, taken by collect-youtube at most once per 20 h per creator) and the latest item scores.
- **Growth**: latest followers vs the newest snapshot ≥ 20 h older (within 10 days); growth rate = Δ/previous. Robust z within the platform (median/MAD, falls back to mean absolute deviation when MAD = 0; needs ≥ 8 creators), mapped through a logistic to 0–100.
- **Items**: average score of the creator's currently scored items.
- **Size**: follower percentile within the platform.
- Score = 0.45·growth + 0.40·items + 0.15·size, re-normalised over the components that exist. Missing components are stored as null, never guessed. Hidden subscriber counts are null.
- Retention 14 days.
