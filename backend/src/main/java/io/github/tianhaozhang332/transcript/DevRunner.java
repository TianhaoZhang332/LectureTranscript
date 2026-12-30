package io.github.tianhaozhang332.transcript;

import io.github.tianhaozhang332.transcript.entity.CourseEntity;
import io.github.tianhaozhang332.transcript.entity.LectureEntity;
import io.github.tianhaozhang332.transcript.entity.SegmentEntity;
import io.github.tianhaozhang332.transcript.repository.CourseRepository;
import io.github.tianhaozhang332.transcript.repository.LectureRepository;
import io.github.tianhaozhang332.transcript.repository.SegmentRepository;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Component;

@Component
@Profile("demo")
public class DevRunner implements ApplicationRunner {
  private final CourseRepository courseRepository;
  private final LectureRepository lectureRepository;
  private final SegmentRepository segmentRepository;

  public DevRunner(CourseRepository courseRepository, LectureRepository lectureRepository, SegmentRepository segmentRepository) {
    this.courseRepository = courseRepository;
    this.lectureRepository = lectureRepository;
    this.segmentRepository = segmentRepository;
  }

  /**
   * Callback used to run the bean.
   *
   * @param args incoming application arguments
   * @throws Exception on error
   */
  @Override
  public void run(ApplicationArguments args) throws Exception {
    //存一门课, 打印返回对象
    CourseEntity course = courseRepository.save(new CourseEntity(null, "CS 577", "admin", null));
    System.out.println("1. 保存课程，返回：" + course);
    System.out.println("   重新查询：" + courseRepository.findById(course.id()).orElseThrow());

    // 2. 存一节课：courseId 用上一步返回的 id；endedAt 为 null 表示还在上课
    Instant lectureStart = Instant.now();
    LectureEntity lecture = lectureRepository.save(
        new LectureEntity(null, course.id(), "Lecture 1: Greedy", lectureStart, null, null));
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
    lectureRepository.findByCourseIdOrderByStartedAtDesc(course.id())
        .forEach(l -> System.out.println("   " + l));
  }
}
