package io.github.tianhaozhang332.transcript.service;

import io.github.tianhaozhang332.transcript.model.FinalSegment.Boundary;
import java.util.Locale;
import java.util.regex.Pattern;

/** English classroom heuristics for stable transcripts. No audio or extra provider call is needed. */
final class SentenceBoundary {
  private static final Pattern CLOSERS = Pattern.compile("[\"'”’\\])}]+$");
  private static final Pattern ABBREVIATION = Pattern.compile(
      "(?i)(?:^|\\s)(?:dr|prof|mr|mrs|ms|fig|eq|no|e\\.g|i\\.e|vs|cf|st)\\.$");
  private static final Pattern DANGLING = Pattern.compile(
      "\\b(?:a|an|the|and|or|but|because|if|unless|although|whether|while|when|whose|which|"
          + "of|to|from|into|by|with|for|between|than|as|is that|about|"
          + "is|are|was|were|equals|depends on|"
          + "can|could|would|should|will|must|may|might|"
          + "we|they|he|she|i|you|our|your|their|my|its|then|that means|so that)$"
          + "|[=+*/<>−]$");
  private static final Pattern DEPENDENT = Pattern.compile(
      "^(?:(?:so|now|well|and|okay)[, ]+)?(?:if|unless|because|although|even though|"
          + "as long as|provided that|when|whenever|while|suppose that|for each|for every)\\s+");
  private static final Pattern WHY = Pattern.compile("(?i)\\bwhy\\b[^?]*\\?\\s*$");
  private static final Pattern MAIN_CLAUSE = Pattern.compile(
      "[,;:—]\\s*\\S|\\s(?:then|we (?:can|will|should|must|need|have|get|use|see)|"
          + "you (?:can|will|should|must))\\b");
  private static final Pattern LOOP_ACTION = Pattern.compile(
      "^for (?:each|every) .+\\s(?:visit|return|insert|remove|compute|choose|add|check|mark)\\b");
  private static final Pattern CLAUSE_START = Pattern.compile(
      "(?i)^(?:return|choose|take|let|consider|use|add|remove|stop|we|you|then|it|they|he|she|visit|insert|compute)\\b");
  private static final Pattern SUBJECT_START = Pattern.compile(
      "(?i)^(?:the|a|an|all|each|every|both|some|no|this|that|these|those)\\s+");
  private static final Pattern COMPLETE_COPULA = Pattern.compile(
      "\\b(?:here|where|what|how|who|why) (?:it|that|they|we|you|he|she) (?:is|are|was|were)$");
  private static final Pattern UNFINISHED_VERB = Pattern.compile(
      "\\b(?:we|you|they|these|those) (?:have|need|want)$|\\b(?:assume|suppose|know|see|show|"
          + "implies|means|prove|observe|notice|remember|find|say|think|believe) that$");

  private SentenceBoundary() {}

  static boolean complete(String text, Boundary hint) {
    return complete(text, hint, "");
  }

  static boolean complete(String text, Boundary hint, String previous) {
    if (hint == Boundary.CONTINUE || hint == Boundary.FINAL) {
      return hint == Boundary.FINAL;
    }
    String line = CLOSERS.matcher(text.strip()).replaceFirst("").stripTrailing();
    if (hasOpenDelimiter(text)) {
      return false;
    }
    if (line.endsWith("?") || line.endsWith("!")) {
      return true;
    }
    // A measured pause can replace a missing period, but cannot complete an unfinished clause.
    if (hint == Boundary.PAUSE && !line.isEmpty() && Character.isLetterOrDigit(line.codePointBefore(line.length()))) {
      line += ".";
    }
    if (!line.endsWith(".") || line.endsWith("..") || ABBREVIATION.matcher(line).find()) {
      return false;
    }
    String original = line.substring(0, line.length() - 1).stripTrailing();
    String stem = original.toLowerCase(Locale.ROOT);
    // Capital single letters are common identifiers in a CS or math lecture.
    boolean identifier = original.endsWith(" A") || original.endsWith(" I");
    boolean dangling = !identifier && DANGLING.matcher(stem).find() && !COMPLETE_COPULA.matcher(stem).find();
    if (stem.isEmpty() || dangling || UNFINISHED_VERB.matcher(stem).find()) {
      return false;
    }
    if (stem.startsWith("because ") && WHY.matcher(previous).find() && stem.split("\\s+", 4).length >= 4) {
      return true;
    }
    var dependent = DEPENDENT.matcher(stem);
    return !dependent.find() || MAIN_CLAUSE.matcher(stem).find(dependent.end()) || LOOP_ACTION.matcher(stem).find();
  }

  private static boolean hasOpenDelimiter(String text) {
    int brackets = 0;
    boolean quote = false;
    for (int i = 0; i < text.length(); i++) {
      switch (text.charAt(i)) {
        case '(', '[', '{' -> brackets++;
        case ')', ']', '}' -> brackets = Math.max(0, brackets - 1);
        case '"' -> quote = !quote;
        case '“' -> quote = true;
        case '”' -> quote = false;
      }
    }
    return brackets > 0 || quote;
  }

  static String join(String before, String after) {
    String left = before.stripTrailing();
    boolean forcedPeriod = left.endsWith(".") && !left.endsWith("..") && !ABBREVIATION.matcher(left).find();
    if (left.endsWith("…") || left.endsWith("...")) {
      left = left.replaceFirst("(?:…|\\.{3,})$", "");
    } else if (forcedPeriod) {
      // A forced endpoint can supply a period in mid-clause.
      left = left.substring(0, left.length() - 1);
    }
    left = left.stripTrailing();
    String stem = left.toLowerCase(Locale.ROOT);
    boolean newClause = CLAUSE_START.matcher(after).find() || (forcedPeriod && SUBJECT_START.matcher(after).find());
    if (newClause && DEPENDENT.matcher(stem).find() && !left.endsWith(",")
        && !DANGLING.matcher(stem).find() && !UNFINISHED_VERB.matcher(stem).find()) {
      left += ",";
    }
    // Restore sentence case only for common continuations, preserving names and acronyms.
    if (CLAUSE_START.matcher(after).find() && after.length() > 1 && Character.isLowerCase(after.charAt(1))) {
      after = Character.toLowerCase(after.charAt(0)) + after.substring(1);
    }
    return left + " " + after;
  }
}
