import type { FitItem, FitWarning } from "./changes";

/** 화면에 보내는 작업 상태. 판정·사진 분석·원문 수위는 넣지 않는다 (서버 전용) */
export type FitView = {
  id: string;
  createdAt: string;
  profile: string;
  /** stopped = 이 사진과 함께 쓸 수 없는 표현이 있어 일반 표현으로 바꿔야 계속 */
  status: "ready" | "stopped";
  base: string;
  tail: string;
  /** 일반 표현으로 바꾼 작업인지 */
  neutralized: boolean;
  items: FitItem[];
  warnings: FitWarning[];
  applied: string[];
  editsUsed: number;
  editsAllowed: number;
};

export type FitFailure = {
  ok: false;
  code: string;
  message: string;
  creditNotice?: "blockFee" | "blockWarn" | null;
  abuseNotice?: "abuseWarn" | "abuseRestricted" | null;
  /** 수정 요청 실패: 남은 횟수 갱신 */
  editsUsed?: number;
};
export type FitRunResult = { ok: true; session: FitView; balance?: number } | FitFailure;
export type FitEditResult = { ok: true; session: FitView; /** 새 수정안 (일반 표현으로 바꾸기는 바로 반영되어 없음) */ itemId?: string } | FitFailure;
