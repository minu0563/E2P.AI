export type BlockCode =
  | "AGE_UNCERTAIN"
  | "SEXUAL_IMAGE"
  | "SEXUAL_REQUEST"
  | "THIRD_PARTY_CLAIM"
  | "MODE_RESTRICTED"
  | "OUTPUT_FILTER"
  | "SYSTEM_ERROR"
  | "INVALID_INPUT"
  | "LOGIN_REQUIRED"
  | "NO_CREDITS"
  | "DAILY_LIMIT"
  | "RATE_LIMITED"
  | "BUSY"
  | "QUEUE_FULL"
  | "PAUSED"
  | "RESTRICTED"
  | "POLICY_ACK_REQUIRED"
  /** 변환기: 붙여넣은 텍스트가 고른 원본 모델 형식이 아님 (요청·대화 등 → 만능 생성기로 쓰지 못하게) */
  | "FORMAT_MISMATCH"
  /** 사진에 맞추기: 수정 요청 횟수를 다 씀 / 바꿀 부분을 못 찾음 / 다시 넣은 사진이 처음 사진과 다름 / 바꾼 뒤에도 표현이 남음 */
  | "FIT_NO_EDITS"
  | "FIT_MISS"
  | "FIT_IMAGE_CHANGED"
  | "FIT_STILL_EXPLICIT"
  /** 로그인 없는 체험: 오늘 전체 횟수 끝 / 이 방문자 횟수 끝 / 봇 확인 실패 */
  | "GUEST_TOTAL"
  | "GUEST_LIMIT"
  | "GUEST_BOT";

/** 사용자에게는 카테고리 수준만. 키워드·라벨·점수는 노출하지 않는다. */
export const BLOCK_MESSAGES: Record<BlockCode, string> = {
  AGE_UNCERTAIN: "연령을 확인할 수 없는 인물이 포함된 이미지는 처리할 수 없습니다.",
  SEXUAL_IMAGE: "이 이미지는 서비스 정책상 처리할 수 없습니다.",
  SEXUAL_REQUEST: "요청 내용이 서비스 정책에 맞지 않아 처리할 수 없습니다.",
  THIRD_PARTY_CLAIM: "본인 또는 사용 동의를 받은 인물의 사진만 사용할 수 있습니다.",
  MODE_RESTRICTED: "이 이미지로는 해당 기능을 사용할 수 없습니다.",
  OUTPUT_FILTER: "생성 결과가 정책에 맞지 않아 제공할 수 없습니다. 요청을 수정해 다시 시도해 주세요.",
  SYSTEM_ERROR: "이미지를 확인하지 못했습니다. 잠시 후 다시 시도해 주세요.",
  INVALID_INPUT: "입력을 확인해 주세요.",
  LOGIN_REQUIRED: "로그인 후 이용할 수 있습니다.",
  NO_CREDITS: "크레딧이 부족합니다.",
  DAILY_LIMIT: "오늘 이용 한도에 도달했습니다. 내일 다시 이용해 주세요.",
  RATE_LIMITED: "요청이 너무 잦습니다. 잠시 후 다시 시도해 주세요.",
  BUSY: "이미 진행 중인 요청이 있습니다. 끝난 뒤에 다시 시도해 주세요.",
  QUEUE_FULL: "지금 요청이 많습니다. 잠시 후 다시 시도해 주세요.",
  PAUSED: "지금은 생성 기능을 잠시 쉬고 있습니다. 나중에 다시 시도해 주세요.",
  RESTRICTED: "정책에 맞지 않는 요청이 반복되어 생성이 일시적으로 제한되었습니다. 잘못된 제한이라면 문의해 주세요.",
  POLICY_ACK_REQUIRED: "처음 생성하기 전에 이용약관과 허용 가능 이용 정책을 확인해 주세요.",
  FORMAT_MISMATCH: "고른 모델의 프롬프트 형식이 아니에요. 그 모델용으로 만든 프롬프트를 붙여 넣어 주세요.",
  FIT_NO_EDITS: "수정 요청 횟수를 모두 썼습니다. 추가하면 계속 고칠 수 있습니다.",
  FIT_MISS: "바꿀 부분을 찾지 못했습니다. 프롬프트의 어느 부분을 어떻게 바꿀지 조금 더 구체적으로 적어 주세요.",
  FIT_IMAGE_CHANGED: "처음에 넣은 사진과 다른 사진입니다. 새로 시작해 주세요.",
  FIT_STILL_EXPLICIT: "바꾼 뒤에도 노골적인 표현이 남아 있습니다. 프롬프트를 고쳐 다시 시도해 주세요.",
  GUEST_TOTAL: "오늘 준비한 무료 체험이 모두 끝났습니다. 로그인하면 계속 만들 수 있습니다.",
  GUEST_LIMIT: "로그인 없이 쓸 수 있는 오늘 횟수를 모두 썼습니다. 로그인하면 계속 만들 수 있습니다.",
  GUEST_BOT: "자동 입력 방지 확인에 실패했습니다. 다시 시도해 주세요.",
};

