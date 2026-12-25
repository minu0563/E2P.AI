/**
 * 비교 결과 → 자동 밑줄 (순수 함수, 테스트 대상). total_plan.md 1.3·1.4·1.5.
 * AI가 낸 것 중 원문에 정확히 한 번 있고, 형식 표시·대사를 건드리지 않고, 수위·외모 기준을 통과한 것만 남긴다.
 */
import { fitArticle, findOnce, type FitChange, type FitItem, type FitWarning } from "./changes";

export type CompareOutput = {
  items: { original: string; kind: string; photo_shows: string; verdict: string; replacement: string }[];
  motions: { original: string; needs: string; needed_part_in_frame: boolean }[];
};

const PERSON = "(?:man|men|woman|women|person|people|couple|boy|girl|lady|guy|gentleman|male|female|adult)s?";
/** 사람 앞의 나이·인종·외모 형용사 ("an older white man" → "a man"). 물건·장소의 old·white는 건드리지 않는다 */
const LOOKS =
  "(?:very|older|old|elderly|aged|younger|young|middle-aged|teenage|white|black|asian|east asian|caucasian|african|african-american|hispanic|latino|latina|indian|korean|japanese|chinese|european|western|beautiful|pretty|handsome|attractive|gorgeous|slim|slender|skinny|thin|fat|chubby|muscular|curvy|petite)";
const LOOKS_BEFORE_PERSON = new RegExp(`\\b(?:${LOOKS}[\\s,]+(?:and\\s+)?)+(?=(?:[a-z-]+[\\s]+)?${PERSON}\\b)`, "gi");
/** 이런 말이 남으면 수정안을 버린다 (얼굴·피부·체형·표정) */
const FACE = /\b(skin|complexion|wrinkl\w*|freckles?|face|facial|expression|smil\w*|eyes?|lips?|cheeks?|jawline|attractive|\w+-year-old|year[- ]old|in (his|her|their) (teens|\w+ties))\b/i;
/** 형식 표시·대사 태그를 포함한 부분은 고치지 않는다 */
const LABEL = /integrated_multimodal_description|overall_soundscape|non_diegetic_music|\[Shot|<\/?d>|<Picture/i;

export const stripLooks = (t: string) => {
  const out = t.replace(LOOKS_BEFORE_PERSON, "").replace(/ {2,}/g, " ").trim();
  // 형용사를 뺀 자리의 a/an ("an older man" → "a man")
  return out === t.trim() ? out : out.replace(new RegExp(`\\ban(?= ${PERSON}\\b)(?! adult)`, "gi"), (m) => m.slice(0, 1));
};

const norm = (t: string) => t.toLowerCase().replace(/^(a|an|the)\s+/, "").replace(/\s+/g, " ").trim();

/** 대사(<d>…</d>)와 소리·음악 칸의 범위: 자동 밑줄은 여기를 건드리지 않는다 */
function lockedRanges(body: string) {
  const out: [number, number][] = [...body.matchAll(/<d>[\s\S]*?<\/d>/gi)].map((m) => [m.index, m.index + m[0].length]);
  const audio = /(overall_soundscape|non_diegetic_music)\s*:/i.exec(body);
  if (audio) {
    // 칸은 소리·음악이 끝에 모여 있다. 설명 칸이 뒤에 오는 드문 경우만 거기까지
    const after = body.slice(audio.index).search(/integrated_multimodal_description\s*:/i);
    out.push([audio.index, after < 0 ? body.length : audio.index + after]);
  }
  return out;
}

export function toItems(
  body: string,
  out: CompareOutput,
  /** 원문·새 글이 수위 기준에 걸리는지 (서버의 키워드 검사) */
  unsafe: (text: string) => boolean,
): { items: FitItem[]; warnings: FitWarning[] } {
  const locked = lockedRanges(body);
  const inLocked = (i: number, len: number) => locked.some(([a, b]) => i < b && i + len > a);
  const taken: [number, number][] = [];
  const found: { at: number; item: Omit<FitItem, "id"> }[] = [];
  for (const x of out.items) {
    if (x.verdict !== "mismatch" || LABEL.test(x.original)) continue;
    const i = findOnce(body, x.original);
    if (i < 0 || inLocked(i, x.original.length)) continue;
    const clean = stripLooks(x.replacement);
    // 문장 첫머리를 바꾸면 새 글도 대문자로 시작한다
    const text = /^[A-Z]/.test(x.original) && /(^|[.!?:\]])\s*$/.test(body.slice(0, i)) ? clean.charAt(0).toUpperCase() + clean.slice(1) : clean;
    if (norm(text) === norm(x.original) || FACE.test(text) || LABEL.test(text)) continue;
    if (unsafe(x.original) || unsafe(text)) continue;
    const change: FitChange = fitArticle(body, { op: "replace", original: x.original, text });
    const at = findOnce(body, change.original);
    if (at < 0) continue;
    const end = at + change.original.length;
    if (taken.some(([a, b]) => at < b && end > a)) continue;
    taken.push([at, end]);
    const shows = FACE.test(x.photo_shows) || unsafe(x.photo_shows) ? "" : stripLooks(x.photo_shows).slice(0, 120);
    found.push({ at, item: { type: "fit", kind: x.kind, ...(shows && { shows }), changes: [change] } });
  }
  const items = found.sort((a, b) => a.at - b.at).map((f, n) => ({ id: `s${n + 1}`, ...f.item }));
  const warnings: FitWarning[] = [];
  for (const m of out.motions) {
    if (m.needed_part_in_frame || findOnce(body, m.original) < 0 || unsafe(m.original) || LABEL.test(m.original)) continue;
    if (!warnings.some((w) => w.original === m.original)) warnings.push({ original: m.original, needs: m.needs.slice(0, 60) });
  }
  return { items, warnings };
}

/** 수정 요청 결과에서 원문에 실제로 있는 변경만 남긴다. 고른 부분이 있으면 그 안의 것만 */
export function toEditChanges(
  text: string,
  changes: FitChange[],
  selected?: { start: number; text: string },
): FitChange[] {
  const spans: [number, number][] = [];
  const out: FitChange[] = [];
  for (const c of changes) {
    // 요청하지 않은 외모 말은 뺀다. 원문에 있던 말이면 그대로 둔다 (사용자가 쓴 글이므로)
    const t = stripLooks(c.original) === c.original.trim() ? stripLooks(c.text) : c.text.trim();
    if (c.op === "add_after" && (!t || selected)) continue;
    if (c.op === "replace" && c.original === t) continue;
    let change: FitChange = { op: c.op, original: c.original, text: t };
    let i: number;
    if (selected) {
      const k = findOnce(selected.text, c.original);
      if (k < 0) continue;
      i = selected.start + k;
      // 고른 부분 안에서는 하나지만 전체에는 여러 번 나올 수 있다 → 하나로 정해질 때까지 앞뒤 단어를 붙인다
      const w = widen(text, i, i + c.original.length, t);
      if (!w) continue;
      change = w;
    } else {
      i = findOnce(text, c.original);
      if (i < 0) continue;
    }
    if (change.op === "replace") change = fitArticle(text, change);
    const at = findOnce(text, change.original);
    if (at < 0) continue;
    const span: [number, number] = change.op === "replace" ? [at, at + change.original.length] : [at + change.original.length, at + change.original.length];
    if (spans.some(([a, b]) => span[0] < b && span[1] > a)) continue;
    spans.push(span);
    out.push(change);
  }
  return out;
}

/** 원문 범위를 앞뒤 단어로 넓혀 전체에서 한 번만 나오게 한다. 넓힌 글자는 새 글에도 그대로 붙인다 */
export function widen(text: string, start: number, end: number, replacement: string): FitChange | null {
  let a = start;
  let b = end;
  for (let n = 0; n < 40; n++) {
    const original = text.slice(a, b);
    if (findOnce(text, original) >= 0) return { op: "replace", original, text: text.slice(a, start) + replacement + text.slice(end, b) };
    const na = Math.max(0, text.slice(0, a).search(/\S+\s*$/));
    const m = /^\s*\S+/.exec(text.slice(b));
    if (a === 0 && !m) return null;
    a = a === 0 ? 0 : na;
    b += m ? m[0].length : 0;
  }
  return null;
}
