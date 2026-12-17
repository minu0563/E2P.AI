-- 크롬 익스텐션 계정 연결: 세션 종류(web | extension) + 일회용 연결 코드(PKCE)
ALTER TABLE "Session" ADD COLUMN "client" TEXT NOT NULL DEFAULT 'web';

CREATE TABLE "ExtAuthCode" (
    "id" TEXT NOT NULL,
    "codeHash" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "challenge" TEXT NOT NULL,
    "extId" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ExtAuthCode_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ExtAuthCode_codeHash_key" ON "ExtAuthCode"("codeHash");
CREATE INDEX "ExtAuthCode_expiresAt_idx" ON "ExtAuthCode"("expiresAt");

ALTER TABLE "ExtAuthCode" ADD CONSTRAINT "ExtAuthCode_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
