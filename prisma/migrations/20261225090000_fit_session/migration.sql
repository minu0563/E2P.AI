-- CreateTable
CREATE TABLE "FitSession" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "profile" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "base" TEXT NOT NULL,
    "tail" TEXT NOT NULL DEFAULT '',
    "status" TEXT NOT NULL,
    "imageHash" TEXT NOT NULL,
    "analysis" JSONB NOT NULL,
    "ageAmbiguous" BOOLEAN NOT NULL DEFAULT false,
    "items" JSONB NOT NULL DEFAULT '[]',
    "warnings" JSONB NOT NULL DEFAULT '[]',
    "applied" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "editsUsed" INTEGER NOT NULL DEFAULT 0,
    "editsAllowed" INTEGER NOT NULL,
    "freeMisses" INTEGER NOT NULL DEFAULT 0,
    "noRecord" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FitSession_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "FitSession_userId_createdAt_idx" ON "FitSession"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "FitSession_createdAt_idx" ON "FitSession"("createdAt");

-- AddForeignKey
ALTER TABLE "FitSession" ADD CONSTRAINT "FitSession_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

