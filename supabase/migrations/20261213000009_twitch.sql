-- Twitch clips are their own content type (short highlights cut from streams).
alter table public.content_types drop constraint content_types_id_check;
alter table public.content_types add constraint content_types_id_check
  check (id in ('video','post','reel','short','image','hashtag','sound','audio','comment','discussion','livestream','vod','clip'));
insert into public.content_types (id) values ('clip') on conflict do nothing;

-- Twitch collector: live streams hourly at :15, top-game clips every 3 hours.
select cron.schedule('collect-twitch', '15 * * * *', $$select app.invoke_function('collect-twitch')$$);
