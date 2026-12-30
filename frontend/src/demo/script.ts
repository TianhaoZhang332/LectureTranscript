/** 演示课堂的台词，同时当作译文词典。 */
export const SCRIPT: [en: string, zh: string][] = [
  ['Let us start with a scheduling problem.', '我们从一个排课问题开始。'],
  ['How many classes can one room hold?', '一间教室最多能排几节课？'],
  ['Each class has a start time and a finish time.', '每节课都有开始时间和结束时间。'],
  ['Two classes conflict if they overlap.', '两节课时间重叠就算冲突。'],
  ['Picking the earliest start does not work.', '选最早开始的，行不通。'],
  ['One long class could block the whole day.', '一节很长的课就能占掉一整天。'],
  ['What about picking the shortest one?', '那选最短的呢？'],
  ['That also fails, and here is the counterexample.', '同样不行，反例在这里。'],
  ['The right greedy rule is to sort by finish time.', '正确的贪心规则是按结束时间排序。'],
  ['Then take every class that does not conflict with the last one.', '然后依次选取与上一节不冲突的课。'],
  ['We prove this with an exchange argument.', '我们用交换论证来证明。'],
  ['Take any optimal solution and compare it with ours.', '任取一个最优解，和我们的解比较。'],
  ['Our first choice never finishes later than theirs.', '我们选的第一节，结束时间不会比它更晚。'],
  ['So we can swap it in without losing anything.', '所以换进来不会有任何损失。'],
  ['Sorting takes n log n time, and the scan is linear.', '排序要 n log n 时间，扫描是线性的。'],
]
export const TRANSLATIONS = new Map(SCRIPT)
