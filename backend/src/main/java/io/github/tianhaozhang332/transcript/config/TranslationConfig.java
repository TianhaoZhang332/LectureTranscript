package io.github.tianhaozhang332.transcript.config;

import io.github.tianhaozhang332.transcript.repository.GlossaryRepository;
import io.github.tianhaozhang332.transcript.repository.TranslationQueue;
import io.github.tianhaozhang332.transcript.service.CaptionTranslator;
import io.github.tianhaozhang332.transcript.service.TranslationDispatcher;
import io.github.tianhaozhang332.transcript.service.TranslationWorker;
import io.github.tianhaozhang332.transcript.service.Translator;
import java.net.URI;
import java.net.http.HttpClient;
import java.time.Duration;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.*;
import org.springframework.core.type.AnnotatedTypeMetadata;
import org.springframework.scheduling.annotation.EnableScheduling;
import tools.jackson.databind.ObjectMapper;

@Configuration(proxyBeanMethods = false)
@Conditional(TranslationConfig.Enabled.class)
@EnableScheduling
public class TranslationConfig {
  static class Enabled implements Condition {
    @Override
    public boolean matches(ConditionContext context, AnnotatedTypeMetadata metadata) {
      var env = context.getEnvironment();
      return switch (env.getProperty("app.translation.enabled", "auto").strip().toLowerCase(java.util.Locale.ROOT)) {
        case "true" -> true;
        case "false" -> false;
        case "auto" -> !env.getProperty("DEEPSEEK_API_KEY", "").isBlank();
        default -> throw new IllegalArgumentException("APP_TRANSLATION_ENABLED must be true, false or auto");
      };
    }
  }

  @Bean
  HttpClient translationClient() {
    return HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(2))
        .followRedirects(HttpClient.Redirect.NEVER).build();
  }

  @Bean
  Translator translator(ObjectMapper mapper, HttpClient translationClient,
      @Value("${DEEPSEEK_API_KEY:}") String deepSeekKey,
      @Value("${OPENAI_API_KEY:}") String openAIKey,
      @Value("${app.translation.primary-timeout-ms:2500}") int primaryTimeout,
      @Value("${app.translation.fallback-timeout-ms:5000}") int fallbackTimeout) {
    return new CaptionTranslator(mapper, translationClient,
        new CaptionTranslator.Endpoint(URI.create("https://api.deepseek.com/chat/completions"),
            deepSeekKey, Duration.ofMillis(primaryTimeout)),
        new CaptionTranslator.Endpoint(URI.create("https://api.openai.com/v1/responses"),
            openAIKey, Duration.ofMillis(fallbackTimeout)));
  }

  @Bean
  TranslationWorker translationWorker(TranslationQueue queue, GlossaryRepository glossary, Translator translator) {
    return new TranslationWorker(queue, glossary, translator);
  }

  @Bean
  TranslationDispatcher translationDispatcher(TranslationWorker worker,
      @Value("${app.translation.workers:3}") int workers) {
    return new TranslationDispatcher(worker, workers);
  }
}
