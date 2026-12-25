/**
 * 사진에 맞추기: 원문 부분 교체 (순수 함수, 서버·화면 공용, 테스트 대상). total_plan.md 1.4.
 * AI는 바꿀 원문과 새 글만 낸다. 실제 교체는 이 코드가 하고, 바꾼 부분 외의 글자는 그대로 둔다.
 * - 원문에 정확히 한 번 나오는 부분만 바꾼다. 없거나 두 번 이상이면 버린다.
 * - 화면과 서버가 같은 함수로 결과를 만든다. 클라이언트는 결과 글이 아니라 "적용한 항목 ID"만 보낸다.
 */
import { NEGATIVE_MARK } from "@/lib/history";

export type FitChange = { op: "replace" | "add_after"; original: string; text: string };

export type FitItem = {
  id: string;
  /** fit = 자동 밑줄, edit = 수정 요청 */
  type: "fit" | "edit";
  /** 자동 밑줄의 종류 (옷, 배경 등) */
  kind?: string;
  /** 사진에 보이는 것 (자동 밑줄의 이유) */
  shows?: string;
  /** 사용자가 적은 요청 (수정 요청) */
  request?: string;
  changes: FitChange[];
};

export type FitWarning = { original: string; needs: string };

/** 정확히 한 번 나오면 그 위치, 아니면 -1 */
export function findOnce(text: string, part: string) {
  if (!part) return -1;
  const i = text.indexOf(part);
  return i >= 0 && text.indexOf(part, i + 1) < 0 ? i : -1;
}

type Op = { start: number; end: number; text: string };

/** 삭제한 자리에 남은 빈칸·쉼표만 정리한다 (이어 붙인 자리 바로 옆 글자만) */
function joinDeleted(left: string, right: string) {
  let l = left;
  let r = right;
  if (/[ \t]$/.test(l) && /^[ \t]/.test(r)) r = r.replace(/^[ \t]+/, "");
  // ", ," / ", ." → 하나로
  if (/,\s*$/.test(l) && /^\s*[,.;!?]/.test(r)) l = l.replace(/,\s*$/, "");
  // " ." → "."
  if (/[ \t]$/.test(l) && /^[,.;!?]/.test(r)) l = l.replace(/[ \t]+$/, "");
  return [l, r] as const;
}

/** 여러 변경을 한 번에 적용. 하나라도 찾지 못하거나 겹치면 null (일부만 바뀌는 일이 없게) */
export function applyChanges(text: string, changes: FitChange[]): string | null {
  const ops: Op[] = [];
  for (const c of changes) {
    const i = findOnce(text, c.original);
    if (i < 0) return null;
    const end = i + c.original.length;
    if (c.op === "replace") ops.push({ start: i, end, text: c.text });
    else ops.push({ start: end, end, text: ` ${c.text.trim()}` });
  }
  if (!ops.length) return null;
  ops.sort((a, b) => a.start - b.start || a.end - b.end);
  for (let k = 1; k < ops.length; k++) if (ops[k].start < ops[k - 1].end) return null;
  let out = text;
  for (const o of ops.reverse()) {
    let left = out.slice(0, o.start);
    let right = out.slice(o.end);
    if (!o.text) [left, right] = joinDeleted(left, right);
    out = left + o.text + right;
  }
  return out;
}

/** 적용한 항목을 순서대로 다시 적용한 결과. 앞의 변경 때문에 더는 맞지 않는 항목은 건너뛰고 applied에서 뺀다 */
export function replay(base: string, items: FitItem[], applied: string[]) {
  const byId = new Map(items.map((i) => [i.id, i]));
  const done: string[] = [];
  let text = base;
  for (const id of applied) {
    const it = byId.get(id);
    if (!it || done.includes(id)) continue;
    const next = applyChanges(text, it.changes);
    if (next === null) continue;
    text = next;
    done.push(id);
  }
  return { text, applied: done };
}

const startsVowel = (s: string) => /^[aeiou]/i.test(s) && !/^(uni|use|usu|euro|one\b)/i.test(s);

/**
 * 관사 맞추기: 바로 앞의 a/an/the와 새 글이 겹치거나("a a girl") a/an이 틀리면("a orange") 관사까지 바꾸는 부분에 넣는다.
 * 새 글이 비면(사진에 없는 물건) 남는 관사도 함께 뺀다. 넓힌 원문도 한 번만 나와야 한다(앞 글자가 붙으므로 항상 그렇다).
 */
export function fitArticle(text: string, c: FitChange): FitChange {
  if (c.op !== "replace") return c;
  const i = findOnce(text, c.original);
  if (i < 0) return c;
  const m = /(^|[^\p{L}])((a|an|the)[ \t]+)$/iu.exec(text.slice(0, i));
  if (!m) return c;
  const [, , gap, art] = m;
  const widen = (t: string): FitChange => ({ op: "replace", original: gap + c.original, text: t });
  const cased = (t: string) => (/^[A-Z]/.test(art) ? t.charAt(0).toUpperCase() + t.slice(1) : t);
  if (!c.text) return widen("");
  if (/^(a|an|the|one|two|three|some|several|many|his|her|their|its)\s/i.test(c.text)) return widen(cased(c.text));
  if (/^an?$/i.test(art) && startsVowel(c.text) !== (art.toLowerCase() === "an")) {
    return widen(cased(`${startsVowel(c.text) ? "an" : "a"} ${c.text}`));
  }
  return c;
}

/** 부정 프롬프트는 고치지 않는다: 본문만 다루고 뒷부분은 그대로 붙인다 */
export function splitTail(text: string) {
  const i = text.indexOf(NEGATIVE_MARK);
  const m = i >= 0 ? i : text.search(/\n\s*negative prompt\s*:/i);
  return m < 0 ? { body: text, tail: "" } : { body: text.slice(0, m), tail: text.slice(m) };
}

/** 두 글에서 형식 표시(칸 이름·샷·대사 태그·빈칸)의 개수가 같은지. 하나라도 사라지거나 늘면 false */
export function keepsLabels(before: string, after: string, placeholder: string, opts: { dialogue?: boolean } = {}) {
  const marks = [/integrated_multimodal_description\s*:/gi, /overall_soundscape\s*:/gi, /non_diegetic_music\s*:/gi, /\[Shot \d+\]/gi, /<Picture \d+>/gi];
  const n = (t: string, re: RegExp) => (t.match(re) ?? []).length;
  // 대사는 요청하면 뺄 수 있다. 여는 태그와 닫는 태그의 짝만 맞으면 된다
  if (n(after, /<d>/gi) !== n(after, /<\/d>/gi)) return false;
  if (!opts.dialogue && n(before, /<d>/gi) !== n(after, /<d>/gi)) return false;
  return marks.every((re) => n(before, re) === n(after, re)) && before.split(placeholder).length === after.split(placeholder).length;
}
