-- 프롬프트 변환기: 생성 결과의 모델 중립 구조(IR), 변환 기록(원본 요청·원본 프로필·변환 정보)
ALTER TABLE "GenerationLog" ADD COLUMN "ir" JSONB;
ALTER TABLE "GenerationLog" ADD COLUMN "sourceRequestId" TEXT;
ALTER TABLE "GenerationLog" ADD COLUMN "sourceProfile" TEXT;
ALTER TABLE "GenerationLog" ADD COLUMN "convert" JSONB;

CREATE INDEX "GenerationLog_sourceRequestId_idx" ON "GenerationLog"("sourceRequestId");
CREATE INDEX "GenerationLog_userId_mode_createdAt_idx" ON "GenerationLog"("userId", "mode", "createdAt");
