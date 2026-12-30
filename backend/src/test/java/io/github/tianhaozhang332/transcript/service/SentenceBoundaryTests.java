package io.github.tianhaozhang332.transcript.service;

import static io.github.tianhaozhang332.transcript.model.FinalSegment.Boundary.*;
import static org.junit.jupiter.api.Assertions.*;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

class SentenceBoundaryTests {
  @ParameterizedTest
  @ValueSource(strings = {
      "Return A.", "Pick the shorter interval.", "What is the time complexity?",
      "If the graph is connected, visit every vertex.", "If x is zero then return one.",
      "When x increases we can stop.", "Be careful!", "The cost is O(n log n).",
      "She said, “Use a queue.”", "Consider Fig. 3.", "Set x to 2.5.",
      "We follow Dr. Li's example.", "Look at the array (the one on the left).",
      "Here it is.", "That's how it is.", "We know what it is."
  })
  void clearEnding(String text) {
    assertTrue(SentenceBoundary.complete(text, AUTO));
  }

  @ParameterizedTest
  @ValueSource(strings = {
      "If the queue is empty.", "Now, if we can find a path.", "If you use a queue.",
      "Because the cost increases.", "We need to.", "The reason is that.",
      "The time complexity is.", "The value is.", "When the loop ends,",
      "A matrix of.", "We get x =.", "For instance, e.g.", "Let us ask Prof.",
      "We can.", "We should choose the", "The cost is...", "Now consider…",
      "Let x be the first element", "Consider (for example.", "He said “we'll see.",
      "We can prove that.", "The next instruction is.", "The vertices are.", "X equals."
  })
  void unfinishedDespitePossiblePunctuation(String text) {
    assertFalse(SentenceBoundary.complete(text, AUTO));
  }

  @Test
  void userHintsAreAuthoritative() {
    assertTrue(SentenceBoundary.complete("Next slide", FINAL));
    assertFalse(SentenceBoundary.complete("The result looks good.", CONTINUE));
  }

  @Test
  void aMeasuredPauseCanSupplyPunctuationButCannotOverrideGrammar() {
    assertTrue(SentenceBoundary.complete("Visit every vertex", PAUSE));
    assertFalse(SentenceBoundary.complete("If the queue is empty", PAUSE));
    assertFalse(SentenceBoundary.complete("We need to", PAUSE));
    assertFalse(SentenceBoundary.complete("Consider Dr.", PAUSE));
    assertFalse(SentenceBoundary.complete("For instance,", PAUSE));
    assertFalse(SentenceBoundary.complete("Visit every vertex", AUTO));
  }

  @Test
  void aWhyQuestionCanBeAnsweredWithBecauseAndALoopNeedsItsAction() {
    String reason = "Because each vertex is processed only once.";
    assertFalse(SentenceBoundary.complete(reason, AUTO));
    assertTrue(SentenceBoundary.complete(reason, AUTO, "Why does the algorithm terminate?"));
    assertFalse(SentenceBoundary.complete("Because we have to.", AUTO, "Why?"));
    assertFalse(SentenceBoundary.complete(reason, CONTINUE, "Why?"));
    assertFalse(SentenceBoundary.complete("For each neighbor.", AUTO));
    assertTrue(SentenceBoundary.complete("For each neighbor visit its children.", AUTO));
    assertEquals("For each neighbor, we add an item.", SentenceBoundary.join("For each neighbor.", "We add an item."));
    assertEquals("We need to visit the root.", SentenceBoundary.join("We need to.", "Visit the root."));
  }

  @Test
  void joiningRepairsForcedPunctuationAndPreservesAbbreviations() {
    assertEquals("If the queue is empty, return zero.",
        SentenceBoundary.join("If the queue is empty.", "return zero."));
    assertEquals("We need to check this.", SentenceBoundary.join("We need to.", "check this."));
    assertEquals("Dr. Li is next.", SentenceBoundary.join("Dr.", "Li is next."));
    assertEquals("So the answer is five.", SentenceBoundary.join("So the answer is...", "five."));
    assertEquals("If we choose the edge, stop.", SentenceBoundary.join("If we choose the", "edge, stop."));
    String clause = SentenceBoundary.join("If there is a cycle.", "the algorithm fails.");
    assertEquals("If there is a cycle, the algorithm fails.", clause);
    assertTrue(SentenceBoundary.complete(clause, AUTO));
    assertFalse(SentenceBoundary.complete(SentenceBoundary.join("If we choose", "the red vertex."), AUTO));
    assertFalse(SentenceBoundary.complete(SentenceBoundary.join("If the queue.", "is empty."), AUTO));
  }
}
