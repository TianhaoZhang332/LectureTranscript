-- Keep the original UUID, timestamp and transcript even when one translation covers several turns.
ALTER TABLE segments DROP CONSTRAINT segments_translation_status_check;
ALTER TABLE segments
    ADD COLUMN boundary_hint TEXT NOT NULL DEFAULT 'AUTO'
        CHECK (boundary_hint IN ('AUTO', 'CONTINUE', 'FINAL')),
    ADD COLUMN translation_input TEXT,
    ADD COLUMN translation_target_id BIGINT REFERENCES segments (id),
    ADD COLUMN translation_backfill BOOLEAN NOT NULL DEFAULT false,
    ADD CONSTRAINT segments_translation_status_check CHECK (translation_status IN
        ('DISABLED', 'PENDING', 'PROCESSING', 'COMPLETED', 'FAILED', 'INCOMPLETE', 'MERGED')),
    ADD CHECK ((translation_status = 'MERGED') = (translation_target_id IS NOT NULL)),
    ADD CHECK (translation_target_id IS NULL OR translation_target_id <> id);

CREATE INDEX idx_translation_target ON segments (translation_target_id)
    WHERE translation_target_id IS NOT NULL;
CREATE INDEX idx_translation_priority ON segments (translation_backfill, translation_due_at, id)
    WHERE translation_due_at IS NOT NULL;
