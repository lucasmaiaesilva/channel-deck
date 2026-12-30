INSERT INTO channel_deck.channel (platform, handle, name, robot_look) VALUES
    ('youtube', '@omanualmoderno', 'Manual Moderno', 0),
    ('youtube', '@DataRankedMemes', 'DataRankedMemes', 1),
    ('youtube', '@DataRankedGames', 'DataRankedGames', 2),
    ('youtube', '@DataRankedStatistics', 'DataRankedStatistics', 3),
    ('tiktok', '@omanualmoderno', 'Manual Moderno', 4),
    ('tiktok', '@data.ranked', 'Data Ranked', 5);

INSERT INTO channel_deck.goal
    (platform, key, metric, target, window_days, alternative_group, level, valid_from, valid_until, note)
VALUES
    ('youtube', 'subscribers', 'followers', 1000, NULL, NULL, 'principal', '1970-01-01', '2027-01-31', NULL),
    ('youtube', 'watch_hours', 'long_video_hours', 4000, 365, 'watch', 'principal', '1970-01-01', '2027-01-31', NULL),
    ('youtube', 'shorts_views', 'shorts_views', 10000000, 90, 'watch', 'principal', '1970-01-01', '2027-01-31', NULL),
    ('youtube', 'subscribers', 'followers', 1000, NULL, NULL, 'principal', '2027-02-01', NULL, NULL),
    ('youtube', 'watch_hours', 'long_video_hours', 8000, 365, 'watch', 'principal', '2027-02-01', NULL, NULL),
    ('youtube', 'shorts_views', 'shorts_views', 20000000, 90, 'watch', 'principal', '2027-02-01', NULL, NULL),
    ('youtube', 'subscribers', 'followers', 500, NULL, NULL, 'intermediaria', '1970-01-01', NULL, NULL),
    ('youtube', 'public_uploads', 'public_uploads', 3, 90, NULL, 'intermediaria', '1970-01-01', NULL, NULL),
    ('youtube', 'watch_hours', 'long_video_hours', 3000, 365, 'watch', 'intermediaria', '1970-01-01', NULL, NULL),
    ('youtube', 'shorts_views', 'shorts_views', 3000000, 90, 'watch', 'intermediaria', '1970-01-01', NULL, NULL),
    ('tiktok', 'creator_rewards_followers', 'followers', 10000, NULL, NULL, 'principal', '1970-01-01', NULL,
        'video com menos de 1 min nao paga'),
    ('tiktok', 'creator_rewards_views', 'views', 100000, 30, NULL, 'principal', '1970-01-01', NULL, NULL);
