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
/** 명함을 드리는 물음의 꼬리말. 이 물음이 없던 저장은 드린 것으로 본다 (session.ts의 resume) */
export const CARD_ASK = '.card';
/** 찾으러 온 손님에게 맡은 물건을 꺼내 드리는 물음 */
export const HAND_ASK = '.hand';
/** 새벽 수칙을 하나 어길 때마다 깎이는 평정심 */
export const VIOLATION = 15;
type ByDay = Record<1 | 2 | 3 | 4 | 5 | 6 | 7, number>;
/** 날마다의 매출 목표 (원): 그날 새 손님 셋에게 잘 판 값의 80%, 십만 원 아래는 버린다 */
export const TARGET: ByDay = { 1: 10_600_000, 2: 3_800_000, 3: 6_400_000, 4: 10_700_000, 5: 6_100_000, 6: 8_200_000, 7: 6_300_000 };
/** 목표를 낮추기 전의 값. 그때 이미 정산을 마친 날을 저장에서 되살릴 때만 쓴다 */
export const OLD_TARGET: ByDay = { 1: 13_600_000, 2: 5_090_000, 3: 8_320_000, 4: 13_780_000, 5: 8_000_000, 6: 10_600_000, 7: 8_250_000 };
/** VIP가 다시 왔을 때의 호감 (docs/SCRIPT_V2_REVISIT.md §6) */
export const VIP_START = 55;
/** 재방문에서 고르는 작은 소품. 1일차에 덧붙여 권하던 물건과 같은 값이다 */
export const SMALL: Record<'cloth' | 'case', { label: string; amount: number }> = { cloth: { label: 'cloth_set', amount: 120_000 }, case: { label: 'case', amount: 300_000 } };
/** 새벽 손님이 오는 시각: 02:50부터 30분마다. 다섯 번째부터는 문밖에서 04:44 전까지 잠깐씩 응대한다 */
export const NIGHT_TIMES = ['02:50', '03:20', '03:50', '04:20', '04:30', '04:38', '04:42'] as const;
/** 인사부터 끝까지 응대하는 밤손님 수. 늘 문밖에 서 있는 손님도 한 자리를 차지한다 */
export const INSIDE = 4;
/** 일요일 밤: 첫 손님만 안에서 받고, 나머지는 자리가 정해진 두 손님이 오기 전에 문밖에서 만난다 */
export const SUNDAY = { late: ['02:50', '03:05', '03:10', '03:15'], drawer: '04:20' } as const;
/** 한 짝을 미룰 수 있는 횟수 */
export const HOLD_MAX = 2;
export const clamp = (n: number): number => Math.max(0, Math.min(100, n));
