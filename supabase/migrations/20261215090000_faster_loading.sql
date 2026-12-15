-- Faster loading (app 0.3.2). Indexes only: no data, views or permissions change, so this is safe to re-run.
--
-- v_trending_items (Overview, Trending, Videos, Emerging, Creators, the tray) finds "the latest scoring run" with
-- max(item_scores.computed_at) and then every row of that run. item_scores keeps 14 days of hourly runs and was only
-- indexed by item, so both steps read the whole table on every page load. Same for v_topics_latest and
-- topic_observations (90 days kept).
create index if not exists item_scores_computed on public.item_scores (computed_at desc);
create index if not exists topic_observations_time on public.topic_observations (observed_at desc);

-- v_tracked_items joins each tracked creator's videos by creator_id, which had no index.
create index if not exists content_items_creator on public.content_items (creator_id);

-- v_data_quality (Overview status) reads open flags from the last 7 days.
create index if not exists data_quality_flags_open on public.data_quality_flags (created_at desc) where resolved_at is null;

-- Fresh planner statistics so the new indexes are used straight away.
analyze public.item_scores;
analyze public.topic_observations;
analyze public.content_items;
analyze public.data_quality_flags;
