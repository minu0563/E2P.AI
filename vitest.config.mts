import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname),
      // 서버 전용 모듈 표시(server-only)는 테스트에서 빈 모듈로
      "server-only": path.resolve(import.meta.dirname, "tests/server-only-stub.ts"),
    },
  },
  test: {
    include: ["tests/**/*.test.ts", "system/tests/**/*.test.ts"],
    // DB 테스트가 같은 DB를 쓴다. 동시에 돌리면 정리 작업(purgeExpired)끼리 부딪혀 가끔 실패한다
    fileParallelism: false,
  },
});
