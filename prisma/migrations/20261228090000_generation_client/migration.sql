-- 어디서 만들었는지: 크롬 익스텐션이면 "extension", 웹이면 NULL (이 칸이 생기기 전 기록은 구분할 수 없어 모두 NULL)
ALTER TABLE "GenerationLog" ADD COLUMN "client" TEXT;
CREATE INDEX "GenerationLog_client_createdAt_idx" ON "GenerationLog"("client", "createdAt");
