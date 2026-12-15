-- Follower achievement rewards (2026-12-15, thread "Build profile, handle and achievement upgrades").
--
-- Jackson: achievements for your own social media accounts, e.g. hitting 100 YouTube subscribers gives the
-- achievement, a banner and a tag. Start low (first follower) and vary the rewards. The milestones (1, 10, 50, 100,
-- 500, 1K, 10K, 100K for YouTube and TikTok) are worked out by the app from your linked channels (lib/lifetime.ts);
-- each one unlocks a different mix of banners, tags and borders, claimed through claim_rewards like the others.
-- Same ids as packages/shared/src/cosmetics.ts. No new functions: catalog rows only.

insert into public.cosmetics (id, kind, name, rarity, source, sort) values
  ('banner.yt-first', 'banner', 'First Subscriber', 'common', 'reward', 500),
  ('banner.yt-100', 'banner', 'Triple Digits', 'rare', 'reward', 501),
  ('banner.yt-1k', 'banner', 'One Thousand', 'epic', 'reward', 502),
  ('banner.yt-100k', 'banner', 'Hundred K', 'legendary', 'reward', 503),
  ('banner.tt-ten', 'banner', 'Ten Fans', 'common', 'reward', 504),
  ('banner.tt-100', 'banner', 'Hundred Fans', 'rare', 'reward', 505),
  ('banner.tt-10k', 'banner', 'Fan Favorite', 'epic', 'reward', 506),
  ('banner.tt-100k', 'banner', 'Icon', 'legendary', 'reward', 507),
  ('tag.youtuber', 'tag', 'YouTuber', 'common', 'reward', 508),
  ('tag.rising', 'tag', 'Rising', 'common', 'reward', 509),
  ('tag.crowd-pleaser', 'tag', 'Crowd Pleaser', 'rare', 'reward', 510),
  ('tag.1k-club', 'tag', '1K Club', 'epic', 'reward', 511),
  ('tag.headliner', 'tag', 'Headliner', 'epic', 'reward', 512),
  ('tag.superstar', 'tag', 'Superstar', 'legendary', 'reward', 513),
  ('tag.tiktoker', 'tag', 'TikToker', 'common', 'reward', 514),
  ('tag.trending', 'tag', 'Trending', 'rare', 'reward', 515),
  ('tag.viral', 'tag', 'Viral', 'epic', 'reward', 516),
  ('tag.fan-favorite', 'tag', 'Fan Favorite', 'epic', 'reward', 517),
  ('tag.icon', 'tag', 'Icon', 'legendary', 'reward', 518),
  ('border.yt-ten', 'border', 'Ten Subs', 'common', 'reward', 519),
  ('border.yt-100', 'border', 'Century Ring', 'rare', 'reward', 520),
  ('border.yt-10k', 'border', 'Headliner', 'epic', 'reward', 521),
  ('border.yt-100k', 'border', 'Superstar', 'legendary', 'reward', 522),
  ('border.tt-first', 'border', 'First Wave', 'common', 'reward', 523),
  ('border.tt-50', 'border', 'Echo', 'common', 'reward', 524),
  ('border.tt-500', 'border', 'Spotlight', 'rare', 'reward', 525),
  ('border.tt-1k', 'border', 'Viral Ring', 'epic', 'reward', 526),
  ('border.tt-100k', 'border', 'Icon Halo', 'legendary', 'reward', 527)
on conflict (id) do update set kind = excluded.kind, name = excluded.name, rarity = excluded.rarity, source = excluded.source, sort = excluded.sort;
