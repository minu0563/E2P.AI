import { InferenceError, type ChatRequest, type ChatResult } from "./types";

/** 이미지 한 장의 입력 토큰 추정치 (긴 변 1024px, 넉넉하게) */
const IMAGE_TOKENS = 1500;

/**
 * 취소·시간 초과로 결과를 받지 못한 호출의 사용량 추정치.
 * 업체 쪽 호출은 끝까지 돌아 요금이 나갈 수 있는데 실제 토큰 수는 알 수 없다 → 예산을 넘기지 않게 넉넉히 잡는다
 * (입력은 글자 수 ÷ 2 + 이미지, 출력은 그 호출의 상한). 이 값이 없으면 생성·취소를 반복해 예산 상한을 피할 수 있다.
 */
export function unfinishedResult(provider: string, req: ChatRequest): ChatResult {
  return {
    content: "",
    provider,
    model: req.model,
    usage: {
      inputTokens: Math.ceil((req.system.length + req.user.length) / 2) + (req.images?.length ?? 0) * IMAGE_TOKENS,
      outputTokens: req.maxTokens ?? 800,
    },
    timings: { totalMs: 0 },
  };
}

export const isTimeout = (e: unknown) => e instanceof InferenceError && !!e.opts.timeout;
