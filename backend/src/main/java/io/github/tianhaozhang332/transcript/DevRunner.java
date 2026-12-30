package io.github.tianhaozhang332.transcript;

import io.github.tianhaozhang332.transcript.entity.SegmentEntity;
import io.github.tianhaozhang332.transcript.model.SemesterDto;
import io.github.tianhaozhang332.transcript.repository.SegmentRepository;
import io.github.tianhaozhang332.transcript.service.CourseService;
import io.github.tianhaozhang332.transcript.service.LectureService;
import io.github.tianhaozhang332.transcript.service.SemesterService;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

@Component
@Profile("demo")
public class DevRunner implements ApplicationRunner {
  private final SemesterService semesters;
  private final CourseService courses;
  private final LectureService lectures;
  private final SegmentRepository segmentRepository;

  public DevRunner(SemesterService semesters, CourseService courses, LectureService lectures,
      SegmentRepository segmentRepository) {
    this.semesters = semesters;
    this.courses = courses;
    this.lectures = lectures;
    this.segmentRepository = segmentRepository;
  }

  @Override
  @Transactional
  public void run(ApplicationArguments args) {
    var semester = semesters.list("admin").stream().filter(SemesterDto::active).findFirst()
        .orElseGet(() -> semesters.create("admin", "示例学期", LocalDate.now()));
    var course = courses.createCourse("admin", semester.id(), "CS 577", "Algorithms", List.of());
    System.out.println("1. 保存课程，返回：" + course);

    // 2. 存一节课：courseId 用上一步返回的 id；endedAt 为 null 表示还在上课
    var lecture = lectures.startLecture("admin", course.id(), "Lecture 1: Greedy");
    Instant lectureStart = lecture.startedAt();
    System.out.println("2. 保存课次，返回：" + lecture);

    // 3. 同一个 clientId 插入两次，模拟断线重发
    UUID clientId = UUID.randomUUID();
    int first = segmentRepository.insertIfAbsent(
        lecture.id(), clientId, lectureStart.plusSeconds(5), "Today we talk about greedy algorithms.", "AUTO");
    int second = segmentRepository.insertIfAbsent(
        lecture.id(), clientId, lectureStart.plusSeconds(5), "Today we talk about greedy algorithms.", "AUTO");
    System.out.println("3. 第一次插入影响行数 = " + first + "，第二次 = " + second);

    // 4. 再插两句不同 clientId 的
    segmentRepository.insertIfAbsent(
        lecture.id(), UUID.randomUUID(), lectureStart.plusSeconds(12), "First, interval scheduling.", "AUTO");
    segmentRepository.insertIfAbsent(
        lecture.id(), UUID.randomUUID(), lectureStart.plusSeconds(20), "Sort by finish time.", "AUTO");

    // 5. 按时间顺序查出这节课的所有句子（insertIfAbsent 不返回 id，要查出来才能拿到）
    List<SegmentEntity> segments = segmentRepository.findByLectureIdOrderByStartedAt(lecture.id());
    System.out.println("5. 本节课共 " + segments.size() + " 句");

    // 6. 给第一句写入翻译
    SegmentEntity firstSegment = segments.get(0);
    int updated = segmentRepository.setDemoTranslation("今天我们讲贪心算法。", firstSegment.id());
    System.out.println("6. 写入翻译影响行数 = " + updated);

    // 7. 再查一遍，打印每一句，确认翻译已写入
    System.out.println("7. 本节课所有句子：");
    segmentRepository.findByLectureIdOrderByStartedAt(lecture.id())
        .forEach(s -> System.out.println("   " + s));

    // 8. 查这门课的所有课次
    System.out.println("8. 课程 " + course.id() + " 的课次：");
    lectures.getLectures("admin", course.id())
        .forEach(l -> System.out.println("   " + l));
  }
}
