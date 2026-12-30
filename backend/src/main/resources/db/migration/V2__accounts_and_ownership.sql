CREATE TABLE users (
    username VARCHAR(50) PRIMARY KEY,
    password VARCHAR(255) NOT NULL,
    enabled BOOLEAN NOT NULL
);

CREATE TABLE authorities (
    username VARCHAR(50) NOT NULL REFERENCES users (username),
    authority VARCHAR(50) NOT NULL,
    PRIMARY KEY (username, authority)
);

-- Preserve pre-account data without creating a usable default login.
INSERT INTO users VALUES ('admin', '', false);
INSERT INTO authorities VALUES ('admin', 'ROLE_ADMIN'), ('admin', 'ROLE_USER');

ALTER TABLE courses ADD COLUMN owner VARCHAR(50) REFERENCES users (username);
UPDATE courses SET owner = 'admin';
ALTER TABLE courses ALTER COLUMN owner SET NOT NULL;
CREATE INDEX idx_courses_owner_id ON courses (owner, id);

CREATE TABLE invite_codes (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    code_hash CHAR(64) NOT NULL UNIQUE,
    created_by VARCHAR(50) NOT NULL REFERENCES users (username),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    expires_at TIMESTAMPTZ NOT NULL,
    used_at TIMESTAMPTZ,
    used_by VARCHAR(50) REFERENCES users (username),
    CHECK ((used_at IS NULL) = (used_by IS NULL))
);
