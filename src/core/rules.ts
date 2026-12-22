/** 1일차 수치. 대본에 없는 값은 제안이다. */
export const SCORE = {
  start: 40,
  textLiked: 10,
  textDisliked: -5,
  greetMatch: 15,
  greetMiss: -5,
  serveMatch: 5,
  serveMiss: -5,
  offerRight: 40,
  offerWrong: -10,
  tryOn: 3,
  manner: -10,
  askKept: -5,
  vip: 80,
  regular: 85,
  addon: 80,
  probes: 2,
  texts: 3,
} as const;
/** 새벽 수칙을 하나 어길 때마다 깎이는 평정심 */
export const VIOLATION = 15;
/** 1일차 매출 목표 (원) */
export const TARGET = 13_600_000;
export const clamp = (n: number): number => Math.max(0, Math.min(100, n));
