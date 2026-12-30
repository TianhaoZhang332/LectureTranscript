-- The request UUID belongs to one explicit start action, not to a title or a time slot.
ALTER TABLE lectures ADD COLUMN start_request_id UUID;
CREATE UNIQUE INDEX idx_lectures_start_request
    ON lectures (course_id, start_request_id) WHERE start_request_id IS NOT NULL;
CREATE INDEX idx_lectures_archived ON lectures (course_id, id DESC) WHERE archived;

-- Notify only after commit, including when a parent is deleted by cascade.
-- The listener resolves the current state for authorized subscribers. No text travels in NOTIFY.
CREATE FUNCTION notify_lecture_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    PERFORM pg_notify('lecturelive_lectures', OLD.id::text);
    RETURN NULL;
END;
$$;

CREATE TRIGGER lecture_updated AFTER UPDATE OF title, ended_at, archived ON lectures
    FOR EACH ROW WHEN ((OLD.title, OLD.ended_at, OLD.archived)
        IS DISTINCT FROM (NEW.title, NEW.ended_at, NEW.archived))
    EXECUTE FUNCTION notify_lecture_change();

CREATE TRIGGER lecture_deleted AFTER DELETE ON lectures
    FOR EACH ROW EXECUTE FUNCTION notify_lecture_change();
