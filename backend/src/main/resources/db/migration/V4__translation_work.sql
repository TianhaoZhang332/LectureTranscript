-- The sentence and its optional translation work are committed atomically.
ALTER TABLE segments
    ADD COLUMN translation_status TEXT NOT NULL DEFAULT 'DISABLED',
    ADD COLUMN translation_attempts INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN translation_due_at TIMESTAMPTZ,
    ADD COLUMN translation_lease UUID;

UPDATE segments SET translation_status = 'COMPLETED' WHERE text_zh IS NOT NULL;

ALTER TABLE segments
    ADD CHECK (translation_status IN ('DISABLED', 'PENDING', 'PROCESSING', 'COMPLETED', 'FAILED')),
    ADD CHECK ((translation_status = 'COMPLETED') = (text_zh IS NOT NULL)),
    ADD CHECK ((translation_status IN ('PENDING', 'PROCESSING')) = (translation_due_at IS NOT NULL)),
    ADD CHECK ((translation_status = 'PROCESSING') = (translation_lease IS NOT NULL));

CREATE INDEX idx_translation_due ON segments (translation_due_at, id)
    WHERE translation_due_at IS NOT NULL;
