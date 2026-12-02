package io.github.tianhaozhang332.transcript.service;

import java.net.URI;
import java.time.Duration;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.util.UriComponentsBuilder;

@Service
public class SttTokenService {
  public record TokenResponse(String token) {}

  private final RestClient client;
  private final URI tokenUri;
  private final String apiKey;

  public SttTokenService(@Value("${assemblyai.api-key}") String apiKey,
      @Value("${assemblyai.token-url}") String tokenUrl) {
    this.apiKey = apiKey;
    this.tokenUri = UriComponentsBuilder.fromUriString(tokenUrl)
        .queryParam("expires_in_seconds", 60)
        .queryParam("max_session_duration_seconds", 10800)
        .build().toUri();
    var factory = new SimpleClientHttpRequestFactory();
    factory.setConnectTimeout(Duration.ofSeconds(3));
    factory.setReadTimeout(Duration.ofSeconds(5));
    this.client = RestClient.builder().requestFactory(factory).build();
  }

  public TokenResponse issueToken() {
    if (apiKey.isBlank()) {
      throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "STT is not configured");
    }
    TokenResponse response;
    try {
      response = client.get().uri(tokenUri).header(HttpHeaders.AUTHORIZATION, apiKey)
          .retrieve().body(TokenResponse.class);
    } catch (RestClientException exception) {
      throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "Could not obtain an STT token");
    }
    if (response == null || response.token() == null || response.token().isBlank()) {
      throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "STT provider returned no token");
    }
    return response;
  }
}
