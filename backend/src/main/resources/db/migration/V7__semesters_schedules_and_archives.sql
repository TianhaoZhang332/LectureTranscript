CREATE TABLE semesters (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    owner VARCHAR(50) NOT NULL REFERENCES users (username),
    name VARCHAR(50) NOT NULL CHECK (btrim(name) <> ''),
    start_date DATE NOT NULL,
    active BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (owner, id)
);
CREATE UNIQUE INDEX idx_semesters_active ON semesters (owner) WHERE active;

-- Older rows have no user time zone. Use a stable UTC date regardless of the migration session.
INSERT INTO semesters (owner, name, start_date, active)
SELECT c.owner, '原有学期',
       (coalesce(min(l.started_at), min(c.created_at)) AT TIME ZONE 'UTC')::date, true
FROM courses c LEFT JOIN lectures l ON l.course_id = c.id
GROUP BY c.owner;

ALTER TABLE courses
    ADD COLUMN semester_id BIGINT,
    ADD COLUMN code VARCHAR(30) NOT NULL DEFAULT '',
    ADD COLUMN archived BOOLEAN NOT NULL DEFAULT false;
UPDATE courses c SET semester_id = s.id FROM semesters s WHERE s.owner = c.owner;
ALTER TABLE courses
    ALTER COLUMN semester_id SET NOT NULL,
    ALTER COLUMN code DROP DEFAULT,
    ADD FOREIGN KEY (owner, semester_id) REFERENCES semesters (owner, id) ON DELETE CASCADE;
CREATE INDEX idx_courses_semester ON courses (semester_id, id);

CREATE TABLE course_meetings (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    course_id BIGINT NOT NULL REFERENCES courses (id) ON DELETE CASCADE,
    day SMALLINT NOT NULL CHECK (day BETWEEN 1 AND 7),
    start_time TIME NOT NULL CHECK (extract(second FROM start_time) = 0),
    end_time TIME NOT NULL CHECK (extract(second FROM end_time) = 0),
    CHECK (start_time < end_time AND end_time < TIME '24:00')
);
CREATE INDEX idx_course_meetings_course ON course_meetings (course_id, id);

ALTER TABLE lectures
    ADD COLUMN archived BOOLEAN NOT NULL DEFAULT false,
    ADD CHECK (NOT archived OR ended_at IS NOT NULL),
    DROP CONSTRAINT lectures_course_id_fkey,
    ADD FOREIGN KEY (course_id) REFERENCES courses (id) ON DELETE CASCADE;
CREATE INDEX idx_lectures_unfinished ON lectures (course_id) WHERE ended_at IS NULL;

ALTER TABLE course_terms
    DROP CONSTRAINT course_terms_course_id_fkey,
    ADD FOREIGN KEY (course_id) REFERENCES courses (id) ON DELETE CASCADE;
ALTER TABLE segments
    DROP CONSTRAINT segments_lecture_id_fkey,
    ADD FOREIGN KEY (lecture_id) REFERENCES lectures (id) ON DELETE CASCADE;
