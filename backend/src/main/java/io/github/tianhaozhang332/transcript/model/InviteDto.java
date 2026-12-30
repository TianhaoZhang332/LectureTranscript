package io.github.tianhaozhang332.transcript.model;

import java.time.Instant;

public record InviteDto(String code, Instant expiresAt) {}
