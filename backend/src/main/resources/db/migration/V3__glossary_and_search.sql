CREATE TABLE course_terms (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    course_id BIGINT NOT NULL REFERENCES courses (id),
    text_en VARCHAR(50) NOT NULL CHECK (btrim(text_en) <> ''),
    text_zh VARCHAR(50) CHECK (btrim(text_zh) <> '')
);
CREATE UNIQUE INDEX idx_course_terms_en ON course_terms (course_id, lower(text_en));

-- Use English stemming, and literal substring matching for Chinese and technical terms.
CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA public;
CREATE INDEX idx_segments_english ON segments USING gin (to_tsvector('english', text_en));
CREATE INDEX idx_segments_literal ON segments USING gin
    ((text_en || E'\n' || coalesce(text_zh, '')) public.gin_trgm_ops);
