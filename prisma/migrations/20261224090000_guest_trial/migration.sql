-- 로그인 없는 체험: 기록은 공용 사용자 "unknown" 한 줄에 모으고, 방문자 구분값(날마다 바뀌는 해시)은 기록마다 남긴다
ALTER TABLE "GenerationLog" ADD COLUMN "guestKey" TEXT;
CREATE INDEX "GenerationLog_guestKey_idx" ON "GenerationLog"("guestKey");

-- 이메일이 주소 형식이 아니고 googleSub이 없어 이 계정으로는 로그인할 수 없다
INSERT INTO "User" ("id", "email", "name") VALUES ('unknown', 'unknown', '비로그인 체험')
ON CONFLICT DO NOTHING;
