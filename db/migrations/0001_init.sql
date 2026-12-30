CREATE SCHEMA channel_deck;

CREATE TABLE channel_deck.schema_migration (
    version text PRIMARY KEY,
    applied_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE channel_deck.channel (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    platform text NOT NULL CHECK (platform IN ('youtube', 'tiktok')),
    external_id text,
    handle text NOT NULL,
    name text NOT NULL,
    active boolean NOT NULL DEFAULT true,
    robot_look integer NOT NULL,
    UNIQUE (platform, external_id)
);

CREATE UNIQUE INDEX channel_platform_handle_idx ON channel_deck.channel (platform, lower(handle));

CREATE TABLE channel_deck.channel_daily (
    channel_id integer NOT NULL REFERENCES channel_deck.channel (id),
    day date NOT NULL,
    followers_total bigint NOT NULL CHECK (followers_total >= 0),
    views_total bigint NOT NULL CHECK (views_total >= 0),
    views bigint NOT NULL CHECK (views >= 0),
    long_video_minutes double precision NOT NULL CHECK (long_video_minutes >= 0),
    shorts_views bigint NOT NULL CHECK (shorts_views >= 0),
    likes bigint NOT NULL CHECK (likes >= 0),
    login_expired boolean NOT NULL,
    warning text,
    source text NOT NULL,
    data_through date NOT NULL,

    collected_at timestamptz NOT NULL,
    PRIMARY KEY (channel_id, day)
);

CREATE TABLE channel_deck.goal (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    platform text NOT NULL CHECK (platform IN ('youtube', 'tiktok')),
    key text NOT NULL,
    metric text NOT NULL CHECK (metric IN ('followers', 'long_video_hours', 'shorts_views', 'public_uploads', 'views')),
    target bigint NOT NULL CHECK (target > 0),
    window_days integer CHECK (window_days > 0),
    alternative_group text,
    level text NOT NULL CHECK (level IN ('principal', 'intermediaria')),
    valid_from date NOT NULL,
    valid_until date CHECK (valid_until >= valid_from),
    note text,
    UNIQUE (platform, level, key, valid_from)
);

CREATE TABLE channel_deck.goal_progress (
    channel_id integer NOT NULL REFERENCES channel_deck.channel (id),
    goal_id integer NOT NULL REFERENCES channel_deck.goal (id),
    day date NOT NULL,
    value double precision NOT NULL CHECK (value >= 0),
    source text NOT NULL,
    PRIMARY KEY (channel_id, goal_id, day)
);

CREATE TABLE channel_deck.video (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    channel_id integer NOT NULL REFERENCES channel_deck.channel (id),
    external_id text NOT NULL,
    published_day date NOT NULL,
    title text,
    duration_seconds integer CHECK (duration_seconds >= 0),
    public boolean NOT NULL DEFAULT true,
    UNIQUE (channel_id, external_id)
);

CREATE TABLE channel_deck.video_daily (
    video_id integer NOT NULL REFERENCES channel_deck.video (id),
    day date NOT NULL,
    views bigint NOT NULL CHECK (views >= 0),
    likes bigint NOT NULL CHECK (likes >= 0),
    source text NOT NULL,
    PRIMARY KEY (video_id, day)
);

CREATE TABLE channel_deck.collect_run (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    started_at timestamptz NOT NULL,
    finished_at timestamptz NOT NULL CHECK (finished_at >= started_at),
    data_through date NOT NULL,
    source text NOT NULL,
    success_count integer NOT NULL CHECK (success_count >= 0),
    errors jsonb NOT NULL
);

CREATE INDEX collect_run_success_finished_idx ON channel_deck.collect_run (finished_at DESC)
    WHERE success_count > 0;
CREATE INDEX channel_daily_collected_idx ON channel_deck.channel_daily (collected_at);

ALTER TABLE channel_deck.schema_migration ENABLE ROW LEVEL SECURITY;
ALTER TABLE channel_deck.channel ENABLE ROW LEVEL SECURITY;
ALTER TABLE channel_deck.channel_daily ENABLE ROW LEVEL SECURITY;
ALTER TABLE channel_deck.goal ENABLE ROW LEVEL SECURITY;
ALTER TABLE channel_deck.goal_progress ENABLE ROW LEVEL SECURITY;
ALTER TABLE channel_deck.video ENABLE ROW LEVEL SECURITY;
ALTER TABLE channel_deck.video_daily ENABLE ROW LEVEL SECURITY;
ALTER TABLE channel_deck.collect_run ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON SCHEMA channel_deck FROM PUBLIC;
REVOKE ALL ON ALL TABLES IN SCHEMA channel_deck FROM PUBLIC;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA channel_deck FROM PUBLIC;

DO $roles$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
        REVOKE ALL ON SCHEMA channel_deck FROM anon;
        REVOKE ALL ON ALL TABLES IN SCHEMA channel_deck FROM anon;
        REVOKE ALL ON ALL SEQUENCES IN SCHEMA channel_deck FROM anon;
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
        REVOKE ALL ON SCHEMA channel_deck FROM authenticated;
        REVOKE ALL ON ALL TABLES IN SCHEMA channel_deck FROM authenticated;
        REVOKE ALL ON ALL SEQUENCES IN SCHEMA channel_deck FROM authenticated;
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'channel_deck_app') THEN
        GRANT USAGE ON SCHEMA channel_deck TO channel_deck_app;
        GRANT SELECT ON ALL TABLES IN SCHEMA channel_deck TO channel_deck_app;
        GRANT UPDATE (external_id) ON channel_deck.channel TO channel_deck_app;
        GRANT INSERT, UPDATE ON channel_deck.channel_daily, channel_deck.goal_progress,
            channel_deck.video, channel_deck.video_daily TO channel_deck_app;
        GRANT INSERT ON channel_deck.collect_run TO channel_deck_app;
        GRANT USAGE ON ALL SEQUENCES IN SCHEMA channel_deck TO channel_deck_app;

        CREATE POLICY app_read ON channel_deck.schema_migration FOR SELECT TO channel_deck_app USING (true);
        CREATE POLICY app_read ON channel_deck.goal FOR SELECT TO channel_deck_app USING (true);
        CREATE POLICY app_read ON channel_deck.channel FOR SELECT TO channel_deck_app USING (true);
        CREATE POLICY app_bind ON channel_deck.channel FOR UPDATE TO channel_deck_app USING (true) WITH CHECK (true);
        CREATE POLICY app_access ON channel_deck.channel_daily TO channel_deck_app USING (true) WITH CHECK (true);
        CREATE POLICY app_access ON channel_deck.goal_progress TO channel_deck_app USING (true) WITH CHECK (true);
        CREATE POLICY app_access ON channel_deck.video TO channel_deck_app USING (true) WITH CHECK (true);
        CREATE POLICY app_access ON channel_deck.video_daily TO channel_deck_app USING (true) WITH CHECK (true);
        CREATE POLICY app_read ON channel_deck.collect_run FOR SELECT TO channel_deck_app USING (true);
        CREATE POLICY app_insert ON channel_deck.collect_run FOR INSERT TO channel_deck_app WITH CHECK (true);
    END IF;
END;
$roles$;
