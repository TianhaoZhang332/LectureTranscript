ALTER TABLE segments DROP CONSTRAINT segments_boundary_hint_check;
ALTER TABLE segments
    ADD COLUMN ended_at TIMESTAMPTZ CHECK (ended_at IS NULL OR ended_at >= started_at),
    ADD COLUMN revision BIGINT NOT NULL DEFAULT 1,
    ADD CONSTRAINT segments_boundary_hint_check CHECK (boundary_hint IN ('AUTO','CONTINUE','PAUSE','FINAL'));

-- NOTIFY is delivered at commit. Repeated changes to the same row in one transaction coalesce.
-- Only opaque identifiers travel on the channel, never classroom text, credentials or audio.
CREATE FUNCTION notify_caption_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'UPDATE' THEN
        NEW.revision := OLD.revision + 1;
    END IF;
    PERFORM pg_notify('lecturelive_segments', NEW.lecture_id::text || ':' || NEW.id::text);
    RETURN NEW;
END;
$$;

-- AFTER INSERT avoids notifications for ON CONFLICT DO NOTHING.
CREATE TRIGGER caption_inserted AFTER INSERT ON segments
    FOR EACH ROW EXECUTE FUNCTION notify_caption_change();
CREATE TRIGGER caption_updated BEFORE UPDATE OF translation_status, text_zh, translation_target_id ON segments
    FOR EACH ROW EXECUTE FUNCTION notify_caption_change();
