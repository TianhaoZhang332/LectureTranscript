package io.github.tianhaozhang332.transcript.service;

import io.github.tianhaozhang332.transcript.model.TermDto;
import java.util.List;

/** One translation unit. Providers receive no usernames, database identifiers or audio. */
@FunctionalInterface
public interface Translator {
  String translate(String courseName, String textEn, List<TermDto> terms) throws Exception;
}
