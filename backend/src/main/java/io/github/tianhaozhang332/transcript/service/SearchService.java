package io.github.tianhaozhang332.transcript.service;

import io.github.tianhaozhang332.transcript.model.SearchPageDto;
import io.github.tianhaozhang332.transcript.repository.SearchRepository;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

@Service
public class SearchService {
  private final SearchRepository search;

  public SearchService(SearchRepository search) {
    this.search = search;
  }

  public SearchPageDto search(String owner, String q, Long courseId, Long lectureId, int limit, int offset) {
    if (limit < 1 || limit > 100 || offset < 0) {
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid search pagination");
    }
    var hits = search.find(owner, Input.text(q, "q", 200), courseId, lectureId, limit + 1, offset);
    return new SearchPageDto(hits.stream().limit(limit).toList(), hits.size() > limit);
  }
}
