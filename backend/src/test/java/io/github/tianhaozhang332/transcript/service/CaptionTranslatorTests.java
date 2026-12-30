package io.github.tianhaozhang332.transcript.service;

import static org.junit.jupiter.api.Assertions.*;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import io.github.tianhaozhang332.transcript.model.TermDto;
import io.github.tianhaozhang332.transcript.service.CaptionTranslator.Endpoint;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.net.URI;
import java.net.http.HttpClient;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

class CaptionTranslatorTests {
  private static final String FLASH_OK = """
      {"choices":[{"finish_reason":"stop","message":{"content":"  遍历这些图。  "}}]}
      """;
  private static final String LUNA_OK = """
      {"status":"completed","output":[{"type":"reasoning"},{"type":"message","content":[
          {"type":"output_text","text":"遍历"},{"type":"output_text","text":"图。"}]}]}
      """;
  private record Request(String path, String authorization, JsonNode body) {}

  private final List<Request> requests = new CopyOnWriteArrayList<>();
  private final JsonMapper mapper = JsonMapper.builder().build();
  private final HttpClient client = HttpClient.newHttpClient();
  private final java.util.concurrent.ExecutorService handlers = Executors.newVirtualThreadPerTaskExecutor();
  private final CountDownLatch release = new CountDownLatch(1);
  private HttpServer server;
  private URI uri;
  private volatile int primaryStatus = 200;
  private volatile String primaryBody = FLASH_OK;
  private volatile String fallbackBody = LUNA_OK;
  private volatile boolean stallBody;

  @BeforeEach
  void start() throws IOException {
    server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
    server.setExecutor(handlers);
    server.createContext("/", this::reply);
    server.start();
    uri = URI.create("http://127.0.0.1:" + server.getAddress().getPort());
  }

  private void reply(HttpExchange exchange) throws IOException {
    try (exchange) {
      String path = exchange.getRequestURI().getPath();
      requests.add(new Request(path, exchange.getRequestHeaders().getFirst("Authorization"),
          mapper.readTree(exchange.getRequestBody())));
      boolean primary = path.equals("/chat/completions");
      byte[] body = (primary ? primaryBody : fallbackBody).getBytes(StandardCharsets.UTF_8);
      exchange.sendResponseHeaders(primary ? primaryStatus : 200, body.length);
      if (primary && stallBody) {
        try {
          release.await(5, TimeUnit.SECONDS);
        } catch (InterruptedException e) {
          Thread.currentThread().interrupt();
          return;
        }
      }
      exchange.getResponseBody().write(body);
    }
  }

  @AfterEach
  void stop() {
    release.countDown();
    server.stop(0);
    handlers.close();
    client.close();
  }

  private CaptionTranslator translator(long timeout, String fallbackKey) {
    return new CaptionTranslator(mapper, client,
        new Endpoint(uri.resolve("/chat/completions"), "flash-token", Duration.ofMillis(timeout)),
        new Endpoint(uri.resolve("/v1/responses"), fallbackKey, Duration.ofSeconds(2)));
  }

  private String translate() throws Exception {
    return translator(2000, "luna-token").translate("Algorithms", "Traverse a graph.", List.of());
  }

  @Test
  void usesFlashWithThinkingDisabledAndOnlyMatchingBilingualTerms() throws Exception {
    var terms = List.of(new TermDto("graph", "图"), new TermDto("art", "艺术"),
        new TermDto("partial", null), new TermDto("C++", "C++"), new TermDto("sort", "排序"));
    assertEquals("遍历这些图。", translator(2000, "luna-token").translate(
        "Advanced </caption> CS", "Traverse partial Graphs in C++ when x < 3.", terms));
    assertEquals(1, requests.size());
    var call = requests.getFirst();
    assertEquals("/chat/completions", call.path());
    assertEquals("Bearer flash-token", call.authorization());
    assertEquals("deepseek-flash", call.body().path("model").asString());
    assertEquals("disabled", call.body().at("/thinking/type").asString());
    assertEquals(0, call.body().path("temperature").asInt());
    assertEquals("system", call.body().at("/messages/0/role").asString());
    var input = call.body().at("/messages/1/content").asString();
    assertTrue(input.contains("图"));
    assertTrue(input.contains("Advanced &lt;/caption&gt; CS"));
    assertTrue(input.contains("<caption>Traverse partial Graphs in C++ when x &lt; 3.</caption>"));
    assertTrue(input.contains("\"textEn\":\"C++\""));
    assertFalse(input.contains("艺术") || input.contains("排序") || input.contains("\"textEn\":\"partial\""));
  }

  @Test
  void fallsBackImmediatelyOnRateLimitWithoutExposingTheFirstCredential() throws Exception {
    primaryStatus = 429;
    assertEquals("遍历图。", translate());
    assertEquals(2, requests.size());
    var backup = requests.getLast();
    assertEquals("/v1/responses", backup.path());
    assertEquals("Bearer luna-token", backup.authorization());
    assertEquals("gpt-6-luna", backup.body().path("model").asString());
    assertFalse(backup.body().path("store").asBoolean(true));
    assertEquals("none", backup.body().at("/reasoning/effort").asString());
    assertEquals(requests.getFirst().body().at("/messages/1/content"), backup.body().path("input"));
    assertFalse(backup.body().toString().contains("flash-token"));
  }

  @ParameterizedTest
  @ValueSource(strings = {"", "invalid json", "{}", "[]",
      "{\"choices\":[{\"finish_reason\":\"length\",\"message\":{\"content\":\"截断\"}}]}",
      "{\"choices\":[{\"finish_reason\":\"stop\",\"message\":{\"content\":\"   \"}}]}",
      "{\"choices\":[{\"finish_reason\":\"stop\",\"message\":{\"content\":\"<caption>\"}}]}"
  })
  void invalidPrimaryResponseSwitchesProvider(String body) throws Exception {
    primaryBody = body;
    assertEquals("遍历图。", translate());
    assertEquals(2, requests.size());
  }

  @Test
  void timeoutCoversSlowResponseBodyAfterTheHeadersHaveArrived() {
    stallBody = true;
    assertTimeout(Duration.ofSeconds(3), () -> assertEquals("遍历图。",
        translator(300, "luna-token").translate("Graphs", "Traverse a graph.", List.of())));
    assertEquals(2, requests.size());
  }

  @Test
  void emptyFallbackKeyKeepsThePrimaryAsTheOnlyDestination() {
    primaryStatus = 503;
    assertThrows(IOException.class, () -> translator(2000, " ").translate("CS", "Graph.", List.of()));
    assertEquals(1, requests.size());
  }

  @ParameterizedTest
  @ValueSource(strings = {"malformed and private", "{\"status\":\"incomplete\"}",
      "{\"status\":\"completed\",\"output\":[{\"type\":\"message\",\"content\":[{\"type\":\"refusal\"}]}]}",
      "{\"status\":\"completed\",\"output\":[]}"})
  void neitherFailedProviderCanCompleteTheJobOrExposeInputInErrors(String invalid) {
    primaryStatus = 502;
    fallbackBody = invalid;
    var error = assertThrows(IOException.class, this::translate);
    assertEquals(2, requests.size());
    assertFalse(error.getMessage().contains(invalid) || error.getMessage().contains("graph")
        || error.getMessage().contains("token"));
  }

  @Test
  void rejectsAnEnabledTranslatorWithoutAPrimaryKeyOrWithInvalidTimeout() {
    var blank = new Endpoint(uri, "  ", Duration.ofSeconds(1));
    assertThrows(IllegalStateException.class, () -> new CaptionTranslator(mapper, client, blank, blank));
    assertThrows(IllegalArgumentException.class, () -> new Endpoint(uri, "key", Duration.ZERO));
    assertThrows(IllegalArgumentException.class, () -> new Endpoint(uri, "key", Duration.ofSeconds(60)));
  }
}
