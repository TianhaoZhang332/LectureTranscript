package io.github.tianhaozhang332.transcript.controller;

import io.github.tianhaozhang332.transcript.service.SttTokenService;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class SttController {
  private final SttTokenService service;

  public SttController(SttTokenService service) {
    this.service = service;
  }

  @PostMapping("/api/stt/token")
  public ResponseEntity<SttTokenService.TokenResponse> issueToken() {
    return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(service.issueToken());
  }
}
