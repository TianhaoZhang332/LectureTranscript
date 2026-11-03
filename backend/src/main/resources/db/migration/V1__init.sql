CREATE TABLE courses (
                         id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
                         name       TEXT        NOT NULL,
                         created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE lectures (
                          id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
                          course_id  BIGINT      NOT NULL REFERENCES courses (id),
                          title      TEXT        NOT NULL,
                          started_at TIMESTAMPTZ NOT NULL,
                          ended_at   TIMESTAMPTZ,                 -- 正在上课时为 NULL
                          created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE segments (
                          id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
                          lecture_id BIGINT      NOT NULL REFERENCES lectures (id),
                          client_id  UUID        NOT NULL UNIQUE, -- 前端为每句生成，用于去重
                          started_at TIMESTAMPTZ NOT NULL,        -- 这句话开始说的时间，用于排序和回看时间戳
                          text_en    TEXT        NOT NULL,
                          text_zh    TEXT,                        -- 翻译异步写入，先为 NULL
                          created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_lectures_course_id ON lectures (course_id);
CREATE INDEX idx_segments_lecture_id_started_at ON segments (lecture_id, started_at);