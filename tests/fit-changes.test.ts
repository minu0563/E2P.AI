import { describe, expect, it } from "vitest";
import { applyChanges, fitArticle, keepsLabels, replay, splitTail, type FitItem } from "@/lib/fit/changes";
import { stripLooks, toEditChanges, toItems, widen } from "@/lib/fit/compare";

const rep = (original: string, text: string) => ({ op: "replace" as const, original, text });
const base = "A woman in a red dress stands on a beach at sunset. The camera slowly pushes in.";

describe("원문 부분 교체", () => {
  it("바꾼 부분 외의 글자는 그대로다", () => {
    const out = applyChanges(base, [rep("a red dress", "a white shirt"), rep("a beach at sunset", "a cozy cafe floor")])!;
    expect(out).toBe("A woman in a white shirt stands on a cozy cafe floor. The camera slowly pushes in.");
  });
  it("원문에 없거나 두 번 나오거나 겹치면 아무것도 바꾸지 않는다", () => {
    expect(applyChanges(base, [rep("a blue dress", "x")])).toBeNull();
    expect(applyChanges("red car, red car", [rep("red", "blue")])).toBeNull();
    expect(applyChanges(base, [rep("red dress", "x"), rep("a red", "y")])).toBeNull();
    expect(applyChanges(base, [rep("a red dress", "x"), rep("nope", "y")])).toBeNull();
  });
  it("새 문장 추가", () => {
    expect(applyChanges(base, [{ op: "add_after", original: "at sunset.", text: "Rain falls." }])).toBe(
      "A woman in a red dress stands on a beach at sunset. Rain falls. The camera slowly pushes in.",
    );
  });
  it("삭제하면 그 자리의 빈칸·쉼표만 정리한다", () => {
    expect(applyChanges("A man, a dog, and a cat  sit.", [rep("a dog", "")])).toBe("A man, and a cat  sit.");
    expect(applyChanges("Peaks, a hawk gliding.", [rep("a hawk gliding", "")])).toBe("Peaks.");
    expect(applyChanges("She holds a bag today.", [rep("a bag", "")])).toBe("She holds today.");
  });
  it("$ 같은 특수 문자도 글자 그대로 넣는다", () => {
    expect(applyChanges("a red sign", [rep("red", "$& $1")])).toBe("a $& $1 sign");
  });
});

describe("적용·되돌리기 (순서대로 다시 적용)", () => {
  const items: FitItem[] = [
    { id: "s1", type: "fit", changes: [rep("a red dress", "a white shirt")] },
    { id: "s2", type: "fit", changes: [rep("a beach at sunset", "a cafe")] },
    { id: "e1", type: "edit", changes: [rep("a white shirt", "a white shirt and jeans")] },
  ];
  it("ID만으로 같은 결과를 만든다", () => {
    expect(replay(base, items, ["s2", "s1", "e1"]).text).toContain("in a white shirt and jeans stands on a cafe.");
  });
  it("앞의 항목을 되돌리면 거기에 기댄 항목도 빠진다", () => {
    const r = replay(base, items, ["e1", "s2"]);
    expect(r.applied).toEqual(["s2"]);
    expect(r.text).toContain("a red dress");
  });
  it("모르는 ID·중복 ID는 무시한다", () => {
    expect(replay(base, items, ["zz", "s1", "s1"]).applied).toEqual(["s1"]);
  });
});

describe("관사", () => {
  const f = (t: string, o: string, r: string) => applyChanges(t, [fitArticle(t, rep(o, r))]);
  it("겹친 관사와 a/an을 맞춘다", () => {
    expect(f("wearing a red dress.", "red dress", "a white shirt")).toBe("wearing a white shirt.");
    expect(f("on a quiet beach.", "quiet beach", "indoor cafe")).toBe("on an indoor cafe.");
    expect(f("on an old pier.", "old pier", "wooden deck")).toBe("on a wooden deck.");
    expect(f("A quiet beach.", "quiet beach", "empty room")).toBe("An empty room.");
    expect(f("with a dog nearby.", "dog", "")).toBe("with nearby.");
  });
  it("맞으면 건드리지 않는다", () => {
    expect(fitArticle("a red dress", rep("red dress", "white shirt")).original).toBe("red dress");
    expect(fitArticle("a car", rep("car", "uniform")).original).toBe("car");
    expect(fitArticle("banana red", rep("red", "orange")).original).toBe("red");
  });
});

describe("자동 밑줄 거르기", () => {
  const h3 = `integrated_multimodal_description: [Shot 1] An older man in a red cap on a beach says <d>[English] Nice red cap!</d>\noverall_soundscape: Waves on a beach at noon.\nnon_diegetic_music: N/A`;
  const item = (original: string, replacement: string, o = {}) => ({ original, kind: "clothing", photo_shows: "x", verdict: "mismatch", replacement, ...o });
  const go = (items: ReturnType<typeof item>[], unsafe = (t: string) => /nude/.test(t)) => toItems(h3, { items, motions: [] }, unsafe).items.map((i) => i.changes[0]);
  it("형식 표시·대사·소리 칸은 밑줄을 만들지 않는다", () => {
    expect(go([item("[Shot 1]", "x"), item("Nice", "Bad"), item("at noon", "at night"), item("overall_soundscape", "x")])).toEqual([]);
  });
  it("나이·인종은 빼고, 얼굴·표정·수위에 걸리면 버린다", () => {
    expect(stripLooks("an older white man")).toBe("a man");
    expect(stripLooks("an old white house")).toBe("an old white house");
    expect(go([item("man", "an older white woman")])[0].text).toBe("a woman");
    expect(go([item("a beach", "smiling face"), item("in a red", "nude")])).toEqual([]);
  });
  it("일치·없는 원문·겹침은 버린다", () => {
    expect(go([item("a beach", "a cafe", { verdict: "match" }), item("nothing", "x")])).toEqual([]);
    expect(go([item("a red cap", "a hat"), item("red cap on", "x")])).toEqual([rep("a red cap", "a hat")]);
  });
  it("안 보이는 부위의 동작만 경고", () => {
    const m = (original: string, ok: boolean) => ({ original, needs: "legs", needed_part_in_frame: ok });
    expect(toItems("She kicks a ball and waves.", { items: [], motions: [m("kicks a ball", false), m("waves", true), m("jumps", false)] }, () => false).warnings).toEqual([
      { original: "kicks a ball", needs: "legs" },
    ]);
  });
});

describe("문장 첫머리", () => {
  it("새 글도 대문자로 시작하고, 문장 중간은 그대로 둔다", () => {
    const go = (body: string, original: string, replacement: string) =>
      toItems(body, { items: [{ original, kind: "place", photo_shows: "cafe", verdict: "mismatch", replacement }], motions: [] }, () => false).items[0].changes[0].text;
    expect(go("He sits. A small kitchen in the afternoon.", "A small kitchen", "a cafe interior")).toBe("A cafe interior");
    expect(go("He sits in Paris now.", "Paris", "a cafe interior")).toBe("a cafe interior");
  });
});

describe("수정 요청 결과 거르기", () => {
  it("없는 원문·바뀌지 않는 것·겹침은 버리고 나머지는 남긴다", () => {
    expect(toEditChanges(base, [rep("nope", "x"), rep("a red dress", "a red dress"), rep("slowly pushes in", "stays static"), rep("pushes in", "x")])).toEqual([
      rep("slowly pushes in", "stays static"),
    ]);
  });
  it("고른 부분 밖은 바꾸지 않는다", () => {
    const start = base.indexOf("The camera");
    expect(toEditChanges(base, [rep("a red dress", "x"), rep("pushes in", "pulls back"), { op: "add_after", original: "in.", text: "y" }], { start, text: base.slice(start) })).toEqual([
      rep("pushes in", "pulls back"),
    ]);
  });
  it("같은 말이 여러 번 나오면 고른 곳만 바뀐다", () => {
    const t = "She waves. He waves. They wave.";
    const c = toEditChanges(t, [rep("waves", "nods")], { start: 14, text: "waves" });
    expect(applyChanges(t, c)).toBe("She waves. He nods. They wave.");
    expect(widen("a a a", 2, 3, "b")).not.toBeNull();
  });
});

describe("형식", () => {
  it("칸 이름이 사라지거나 빈칸 개수가 바뀌면 거른다", () => {
    const h = "integrated_multimodal_description: [Shot 1] A. <d>[English] Hi</d>\noverall_soundscape: B";
    expect(keepsLabels(h, h.replace("A.", "C."), "{x}")).toBe(true);
    expect(keepsLabels(h, h.replace("overall_soundscape:", ""), "{x}")).toBe(false);
    expect(keepsLabels(h, h.replace("</d>", ""), "{x}", { dialogue: true })).toBe(false);
    expect(keepsLabels(h, h.replace("<d>[English] Hi</d>", ""), "{x}", { dialogue: true })).toBe(true);
    expect(keepsLabels("a {x}", "a", "{x}")).toBe(false);
  });
  it("부정 프롬프트는 떼어 둔다", () => {
    expect(splitTail("abc\n\nNegative prompt: blurry")).toEqual({ body: "abc", tail: "\n\nNegative prompt: blurry" });
    expect(splitTail("abc")).toEqual({ body: "abc", tail: "" });
  });
});
