import { AdSlot } from "@/components/ad-slot";
import type { Metadata } from "next";
import { JsonLd } from "@/components/json-ld";
import { breadcrumbJsonLd, localePath, pageMeta, siteUrl } from "@/lib/seo";
import { LocaleLink } from "@/components/locale-link";
import { DocPage } from "@/components/doc-page";
import { GuideToc, PromptAnatomy } from "@/components/guide-motion";
import { getLocale } from "@/lib/i18n";

const PATH = "/guide/wan-2-2";
const META = {
  ko: {
    title: "Wan 2.2 프롬프트 작성법과 예시",
    description:
      "Wan 2.2 이미지→영상(i2v) 프롬프트 작성법. 움직임과 카메라 중심의 짧은 한 단락, 동작 개수, 카메라 문법, 긍정문 제약, 부정 프롬프트와 실제 예시.",
  },
  en: {
    title: "Wan 2.2 Prompt Guide with Examples",
    description:
      "How to write Wan 2.2 image-to-video prompts: one short paragraph about motion and camera, how many actions fit, camera grammar, positive constraints, negative prompts and real examples.",
  },
};

export async function generateMetadata(): Promise<Metadata> {
  return pageMeta(PATH, META);
}

type L = "ko" | "en";

/** 해부도에 쓰는 Wan 2.2 프롬프트(생성기 출력 순서: 동작 → 장면 변경 → 카메라 → 유지 문장 → 조명·스타일, 그 아래 부정 프롬프트). text를 이어 붙이면 전체가 된다 */
const ANATOMY: { text: string; title: Record<L, string>; note: Record<L, string> }[] = [
  {
    text: "The woman in the white linen dress turns slowly toward the sea, ",
    title: { ko: "피사체 + 주 동작", en: "Subject + main action" },
    note: {
      ko: "누가 무엇을 하는지로 바로 시작합니다. 피사체는 \"흰 원피스를 입은 여성\"처럼 몇 단어로만 가리키고, 동작에는 방향과 속도(slowly, quickly)를 붙입니다. 외형·배경은 사진이 이미 정해 주니 다시 쓰지 않습니다.",
      en: "Start straight with who does what. Point to the subject in a few words (\"the woman in the white linen dress\") and give the action a direction and speed (slowly, quickly). The photo already fixes looks and background, so don't repeat them.",
    },
  },
  {
    text: "then lifts her right hand and brushes the windblown hair from her face. ",
    title: { ko: "보조 동작", en: "Follow-up action" },
    note: {
      ko: "주 동작 뒤에 이어질 동작을 하나만 붙입니다. \"then\"으로 순서를 분명히 하세요. 약 5초 영상에는 주 동작 1개 + 보조 동작 1개가 알맞습니다.",
      en: "Add one action that follows the main one, with \"then\" to make the order clear. A clip of about 5 seconds fits one main action plus one follow-up.",
    },
  },
  {
    text: "Her dress ripples gently in the breeze. ",
    title: { ko: "주변 움직임 (선택)", en: "Secondary motion (optional)" },
    note: {
      ko: "옷자락, 머리카락, 물결, 연기처럼 저절로 움직이는 것을 짧게 더하면 화면이 살아납니다. 사진에 이미 있는 것만 움직이게 쓰세요.",
      en: "A short line about things that move on their own (fabric, hair, water, smoke) makes the shot feel alive. Only move things that are already in the photo.",
    },
  },
  {
    text: "Static shot, the camera stays fixed. ",
    title: { ko: "카메라", en: "Camera" },
    note: {
      ko: "카메라는 문장 하나, 움직임 하나입니다. 움직이지 않길 원하면 이렇게 분명히 적어야 합니다. 적지 않으면 카메라가 제멋대로 움직일 수 있습니다.",
      en: "One sentence, one move. If you want no movement, say so like this; leave it out and the camera may drift on its own.",
    },
  },
  {
    text: "Only the woman is in the frame. ",
    title: { ko: "유지할 것 (긍정문)", en: "What stays (positive)" },
    note: {
      ko: "바뀌면 안 되는 것은 \"원하는 상태\"로 씁니다. \"no other people\"처럼 본문에 부정어를 쓰면 오히려 그 단어에 끌려 사람이 생기기 쉽습니다.",
      en: "Write what must not change as the state you want. Negations in the main prompt, like \"no other people\", tend to pull in exactly what they name.",
    },
  },
  {
    text: "Warm sunset light.",
    title: { ko: "조명·스타일 (선택)", en: "Light and style (optional)" },
    note: {
      ko: "조명이나 색감을 바꾸고 싶을 때만 짧게 붙입니다. 사진과 다른 조명을 길게 쓰면 첫 장면과 부딪혀 화면이 흔들릴 수 있습니다.",
      en: "Add this only when you want to change the light or color, and keep it short. A long description that fights the photo can make the first frames jump.",
    },
  },
  {
    text: "\n\nNegative prompt: blurry details, static frame, frozen motion, deformed, extra fingers, malformed limbs, flickering, extra people appearing",
    title: { ko: "부정 프롬프트", en: "Negative prompt" },
    note: {
      ko: "본문과 따로, 부정 프롬프트 칸에 넣습니다. 흐림, 정지 화면, 손가락·팔다리 변형 같은 흔한 결함을 단어로 나열하고, 상황에 맞는 것을 몇 개 더합니다. 꼭 지켜야 할 제약은 본문에 긍정문으로 두고, 부정 프롬프트는 보조로 씁니다.",
      en: "This goes in the negative prompt box, separate from the main text. List common defects such as blur, frozen frames and warped fingers or limbs, plus a few that fit the shot. Keep must-have constraints in the main prompt as positive sentences; the negative prompt is backup.",
    },
  },
];

/** 실제 생성기 형식의 예시 (E2P.AI가 직접 작성, 공식 문서 문장 복사 금지) */
const EXAMPLES = [
  {
    ko: { title: "바람 부는 해변", req: "바다 쪽으로 돌아서며 머리카락을 넘긴다" },
    en: { title: "Windy beach", req: "Turns toward the sea and brushes her hair back" },
    prompt:
      "The woman in the white linen dress turns slowly toward the sea, then lifts her right hand and brushes the windblown hair from her face. Her dress ripples gently in the breeze. Static shot, the camera stays fixed. Only the woman is in the frame.",
    negative:
      "oversaturated colors, overexposed, static frame, blurry details, subtitles, worst quality, low quality, deformed, extra fingers, poorly drawn hands, poorly drawn face, malformed limbs, fused fingers, frozen motion, extra people appearing",
  },
  {
    ko: { title: "자동차 출발", req: "차가 빠르게 출발해 커브를 돈다, 카메라가 따라간다" },
    en: { title: "Car pulling away", req: "The car speeds off around the bend, camera follows" },
    prompt:
      "The red sports car accelerates quickly from a standstill, its rear tires kicking up dust, then leans into the curve and races away down the road. The camera quickly follows the main subject.",
    negative:
      "oversaturated colors, overexposed, static frame, blurry details, subtitles, worst quality, low quality, JPEG artifacts, deformed, frozen motion, cluttered background, camera shake, jitter",
  },
  {
    ko: { title: "배경 바꾸기", req: "창가에서 커피를 마시는데 밖에 눈이 내리게" },
    en: { title: "Changing the scene", req: "Drinks coffee by the window while snow starts falling outside" },
    prompt:
      "The man in the gray sweater raises the mug slowly and takes a sip, then lowers it and looks out the window. Outside the window, snow begins to fall over the street. The camera slowly pushes in slightly. Soft, cool winter light.",
    negative:
      "oversaturated colors, overexposed, static frame, blurry details, subtitles, worst quality, low quality, deformed, extra fingers, poorly drawn hands, poorly drawn face, malformed limbs, frozen motion, face changing, identity drift",
  },
];

const FAQ: Record<L, { q: string; a: string }[]> = {
  ko: [
    {
      q: "Wan 2.2 프롬프트는 영어로 써야 하나요?",
      a: "영어 한 단락이 가장 안정적입니다. 동작 동사와 카메라 표현을 영어로 쓰면 모델이 더 정확하게 따릅니다.",
    },
    {
      q: "Wan 2.2에서 소리나 대사를 넣을 수 있나요?",
      a: "아니요. Wan 2.2 이미지→영상은 소리 없이 영상만 만듭니다. 프롬프트에 소리·대사·음악을 써도 반영되지 않으니 빼고, 움직임과 카메라에 단어를 쓰세요.",
    },
    {
      q: "사진 속 배경이나 옷을 바꿀 수 있나요?",
      a: "네. 동작 뒤에 \"Outside the window, snow begins to fall.\"처럼 바뀌는 내용만 한 문장으로 씁니다. 사진 전체를 다시 묘사하지 않아야 인물이 그대로 유지됩니다.",
    },
  ],
  en: [
    {
      q: "Do Wan 2.2 prompts have to be in English?",
      a: "One English paragraph is the most reliable. The model follows action verbs and camera phrases more precisely in English.",
    },
    {
      q: "Can Wan 2.2 add sound or dialogue?",
      a: "No. Wan 2.2 image-to-video makes silent video. Sound, dialogue or music in the prompt are ignored, so leave them out and spend the words on motion and camera.",
    },
    {
      q: "Can I change the background or the outfit?",
      a: "Yes. After the actions, add one sentence for the change only, e.g. \"Outside the window, snow begins to fall.\" Not re-describing the whole photo keeps the person intact.",
    },
  ],
};

/** 검색 결과용: 이동 경로 + 글 정보 + 자주 묻는 질문 */
function guideJsonLd(locale: L) {
  const base = siteUrl();
  if (!base) return null;
  const m = META[locale];
  return [
    breadcrumbJsonLd(locale, [
      ["E2P.AI", "/"],
      [locale === "ko" ? "프롬프트 가이드" : "Prompt guides", "/guide"],
      ["Wan 2.2", PATH],
    ]),
    {
      "@context": "https://schema.org",
      "@type": "TechArticle",
      headline: m.title,
      description: m.description,
      inLanguage: locale,
      url: `${base}${localePath(locale, PATH)}`,
      about: { "@type": "SoftwareApplication", name: "Wan 2.2" },
      publisher: { "@type": "Organization", name: "E2P.AI", logo: { "@type": "ImageObject", url: `${base}/icon.png` } },
    },
    {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      inLanguage: locale,
      mainEntity: FAQ[locale].map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
    },
  ];
}

/** 카메라 문법: 생성기가 쓰는 Wan 카메라 문장 (lib/camera.ts WAN_BASE와 같게) */
const CAMERA_MOVES = [
  ["Static shot, the camera stays fixed", "고정", "No movement"],
  ["The camera pushes in / pulls back", "다가가기 / 멀어지기", "Move closer / away"],
  ["The camera zooms in / zooms out", "확대 / 축소", "Zoom"],
  ["The camera pans to the left / right", "좌우로 돌리기", "Turn left / right"],
  ["The camera moves to the left / right", "좌우로 이동", "Slide left / right"],
  ["The camera tilts up / tilts down", "위아래로 기울이기", "Tilt up / down"],
  ["The camera rises upward / lowers downward", "위로 올라가기 / 내려가기", "Rise / lower"],
  ["The camera follows the main subject", "따라가기", "Follow the subject"],
  ["The camera arcs around the main subject", "주위 돌기", "Circle around"],
  ["Handheld camera with slight shake", "손으로 든 듯한 흔들림", "Handheld feel"],
  ["First-person POV shot", "1인칭 시점", "Point of view"],
] as const;

/** 흔한 실수 */
const MISTAKES: Record<L, [string, string, string][]> = {
  ko: [
    ["사진에 보이는 옷·배경·조명을 다시 묘사한다", "움직임에 쓸 단어가 줄고, 사진과 다른 장면이 섞인다", "피사체는 몇 단어로만 가리킨다"],
    ["동작을 세 개 이상 넣는다", "동작이 뭉개지거나 뒤쪽 동작이 빠진다", "주 동작 1개 + 보조 동작 1개"],
    ["\"moves\", \"does something\"처럼 모호하게 쓴다", "거의 움직이지 않거나 엉뚱하게 움직인다", "동사 + 방향 + 속도"],
    ["카메라 움직임을 두 가지 이상 쓴다", "카메라가 흔들리거나 장면이 끊긴다", "카메라는 한 문장, 하나만"],
    ["카메라를 아예 쓰지 않는다", "카메라가 제멋대로 움직인다", "고정이면 고정이라고 쓴다"],
    ["본문에 \"no ~\"로 금지한다", "그 단어에 끌려 오히려 나타난다", "원하는 상태를 긍정문으로"],
    ["소리·대사나 [0s-2s] 같은 시간 표기를 쓴다", "반영되지 않고 단어만 낭비된다", "움직임과 카메라에 집중"],
    ["100단어를 훌쩍 넘긴다", "뒤쪽 내용이 무시되기 쉽다", "짧은 한 단락으로"],
  ],
  en: [
    ["Re-describing the outfit, background or light in the photo", "Fewer words for motion, and a different scene creeps in", "Point to the subject in a few words"],
    ["Three or more actions", "Actions blur together or the last ones get dropped", "One main action plus one follow-up"],
    ["Vague words like \"moves\" or \"does something\"", "Little or odd movement", "Verb + direction + speed"],
    ["Two or more camera moves", "Shaky camera or a broken shot", "One camera sentence, one move"],
    ["No camera sentence at all", "The camera drifts on its own", "Say it's fixed when it's fixed"],
    ["Forbidding things with \"no …\" in the main prompt", "What you named tends to show up", "Describe the state you want"],
    ["Sound, dialogue or timings like [0s-2s]", "Ignored, just wasted words", "Focus on motion and camera"],
    ["Going well past 100 words", "The end tends to be ignored", "One short paragraph"],
  ],
};

export default async function Wan22GuidePage() {
  const locale = await getLocale();
  const ko = locale === "ko";
  const toc = [
    { id: "summary", label: ko ? "한눈에 보기" : "At a glance" },
    { id: "format", label: ko ? "프롬프트 구조" : "Prompt structure" },
    { id: "write", label: ko ? "직접 쓰는 법" : "Writing it yourself" },
    { id: "mistakes", label: ko ? "흔한 실수" : "Common mistakes" },
    { id: "examples", label: ko ? "예시" : "Examples" },
    { id: "faq", label: ko ? "자주 묻는 질문" : "FAQ" },
  ];
  return (
    <DocPage
      rails="both"
      title={META[locale].title}
      aside={<GuideToc title={ko ? "목차" : "Contents"} items={toc} />}
      lead={
        ko
          ? "Wan 2.2 이미지→영상에서는 사진이 인물·장면·화풍을 이미 정해 줍니다. 이 가이드는 사진에 보이는 것을 다시 쓰지 않고, 무엇이 어떻게 움직이는지만 짧게 써서 원하는 영상을 얻는 법을 E2P.AI가 정리한 것입니다."
          : "In Wan 2.2 image-to-video, the photo already fixes the subject, scene and style. This guide from E2P.AI shows how to get the clip you want by writing only what moves and how, without re-describing the photo."
      }
    >
      <JsonLd data={guideJsonLd(locale)} />

      <h2 id="summary">{ko ? "한눈에 보기" : "At a glance"}</h2>
      <ol>
        {ko ? (
          <>
            <li>
              <strong>짧은 영어 한 단락:</strong> 100단어 안쪽이 알맞습니다. 정해진 칸이나 시간 표기는 없습니다.
            </li>
            <li>
              <strong>움직임과 카메라만:</strong> 사진에 보이는 건 다시 쓰지 않고, 무엇이 어떻게 움직이는지와 카메라를 씁니다.
            </li>
            <li>
              <strong>원하는 상태는 긍정문으로:</strong> 금지는 본문 대신 부정 프롬프트에, 꼭 지킬 것은 &ldquo;~만 있다&rdquo;처럼 씁니다.
            </li>
          </>
        ) : (
          <>
            <li>
              <strong>One short English paragraph:</strong> about 100 words or fewer, with no fixed fields or timings.
            </li>
            <li>
              <strong>Motion and camera only:</strong> skip what the photo already shows; write what moves, how, and what the camera does.
            </li>
            <li>
              <strong>Say what you want, positively:</strong> put bans in the negative prompt, and write must-haves as &ldquo;only … is in the frame&rdquo;.
            </li>
          </>
        )}
      </ol>

      <h2 id="format">{ko ? "Wan 2.2 프롬프트 구조" : "Wan 2.2 prompt structure"}</h2>
      <p>
        {ko
          ? "Wan 2.2 프롬프트 하나를 부분별로 나눠 봤습니다. 오른쪽 설명을 내려 가며 읽으면 그 부분이 강조됩니다."
          : "Here is one Wan 2.2 prompt, piece by piece. Scroll through the notes and the matching part lights up."}
      </p>
      <PromptAnatomy parts={ANATOMY.map((a) => ({ text: a.text, title: a.title[locale], note: a.note[locale] }))} fullLabel={ko ? "전체 프롬프트 보기" : "Show the full prompt"} />

      <h2 id="write">{ko ? "직접 쓰는 법" : "Writing it yourself"}</h2>
      {ko ? (
        <>
          <h3>1. 동작은 적게, 순서대로</h3>
          <ul>
            <li>Wan 2.2는 약 5초 영상에 맞춰져 있습니다. 주 동작 1개 + 보조 동작 1개가 알맞고, 많아야 3개입니다.</li>
            <li>‘움직인다’보다 ‘바다 쪽으로 천천히 돌아선다’처럼 동사·방향·속도를 씁니다. 순서는 then으로 잇습니다.</li>
            <li>동작만 쓰지 말고 누가 하는지를 붙입니다. ‘dancing’보다 ‘the girl in the red jacket is dancing’.</li>
          </ul>
          <pre>{`The man in the gray sweater stands up quickly from the bench, then walks toward the camera.`}</pre>
        </>
      ) : (
        <>
          <h3>1. Few actions, in order</h3>
          <ul>
            <li>Wan 2.2 is built around clips of about 5 seconds. One main action plus one follow-up fits; three at most.</li>
            <li>Use verbs with direction and speed: “turns slowly toward the sea” rather than “moves”. Chain them with “then”.</li>
            <li>Name who does it: “the girl in the red jacket is dancing”, not just “dancing”.</li>
          </ul>
          <pre>{`The man in the gray sweater stands up quickly from the bench, then walks toward the camera.`}</pre>
        </>
      )}

      <h3>{ko ? "2. 카메라 문법" : "2. Camera grammar"}</h3>
      <p>
        {ko
          ? "카메라는 짧은 문장 하나에 움직임 하나입니다. 속도는 slowly / quickly를, 폭은 끝에 slightly / widely를 붙이고, 보통이면 생략합니다. 주위를 크게 도는 움직임(arc)은 인물이 일그러지기 쉬우니 작게 쓰세요."
          : "One short sentence, one move. Add slowly / quickly for speed and slightly / widely at the end for size; leave them out for normal. Big arcs around a person tend to warp them, so keep arcs small."}
      </p>
      <pre>{`The camera slowly pushes in slightly.
The camera quickly follows the main subject.`}</pre>
      <div className="not-prose my-4 overflow-x-auto">
        <table className="w-full text-sm">
          <tbody>
            {CAMERA_MOVES.map(([en, k, e]) => (
              <tr key={en} className="border-b border-border">
                {/* 카메라 문장이 길어 모바일에서 화면을 넘지 않게 큰 화면에서만 한 줄 */}
                <td className="py-2 pr-4 font-mono text-[12px] text-text sm:whitespace-nowrap">{en}</td>
                <td className="py-2 text-muted">{ko ? k : e}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {ko ? (
        <>
          <h3>3. 원하는 상태는 긍정문으로</h3>
          <p>
            본문에 &ldquo;no other people&rdquo;, &ldquo;don&apos;t move the camera&rdquo;처럼 부정어를 쓰면 모델이 그 단어에 끌려 오히려 사람이 생기거나 카메라가
            움직이기 쉽습니다. 원하는 결과를 그대로 쓰세요.
          </p>
          <pre>{`Only the woman is in the frame.
Static shot, the camera stays fixed.
The background stays the same.`}</pre>
          <h3>4. 조명·스타일은 바꿀 때만</h3>
          <p>
            사진의 빛과 색은 이미 정해져 있습니다. 노을빛으로, 차갑게, 흑백으로처럼 바꾸고 싶을 때만 끝에 짧게 붙입니다. 사진과 다른 조명을 길게 쓰면 첫 장면과
            부딪힙니다.
          </p>
          <pre>{`Warm sunset light.  /  Soft, cool winter light.`}</pre>
          <h3>5. 배경·복장 바꾸기</h3>
          <p>동작 뒤에 바뀌는 내용만 한 문장으로 씁니다. 사진 전체를 다시 묘사하지 않아야 인물이 그대로 유지됩니다.</p>
          <pre>{`... then looks out the window. Outside the window, snow begins to fall over the street.`}</pre>
          <h3>6. 부정 프롬프트</h3>
          <p>
            Wan 2.2는 본문과 별도로 부정 프롬프트를 받습니다. 흔한 결함을 쉼표로 나열한 기본 목록에, 장면에 맞는 것을 두세 개 더합니다. 문장이 아니라 단어로 씁니다.
          </p>
          <pre>{`oversaturated colors, overexposed, static frame, blurry details, subtitles, worst quality, low quality, deformed, extra fingers, poorly drawn hands, poorly drawn face, malformed limbs, fused fingers, frozen motion`}</pre>
          <ul>
            <li>얼굴이 바뀔 걱정이 있으면 face changing, identity drift</li>
            <li>사람이 끼어들면 extra people appearing</li>
            <li>화면이 떨리면 camera shake, jitter / 깜빡이면 flickering</li>
          </ul>
        </>
      ) : (
        <>
          <h3>3. Say what you want, positively</h3>
          <p>
            Negations in the main prompt, like &ldquo;no other people&rdquo; or &ldquo;don&apos;t move the camera&rdquo;, tend to pull in exactly what they name.
            Write the result you want instead.
          </p>
          <pre>{`Only the woman is in the frame.
Static shot, the camera stays fixed.
The background stays the same.`}</pre>
          <h3>4. Light and style only when changing them</h3>
          <p>
            The photo already sets the light and color. Add a short phrase at the end only when you want sunset light, a colder look or black and white. A long
            description that fights the photo clashes with the first frame.
          </p>
          <pre>{`Warm sunset light.  /  Soft, cool winter light.`}</pre>
          <h3>5. Changing the background or outfit</h3>
          <p>After the actions, write only the change in one sentence. Not re-describing the whole photo keeps the person intact.</p>
          <pre>{`... then looks out the window. Outside the window, snow begins to fall over the street.`}</pre>
          <h3>6. Negative prompt</h3>
          <p>
            Wan 2.2 takes a negative prompt separate from the main text. Start from a base list of common defects, comma-separated, and add two or three that fit
            the shot. Use words, not sentences.
          </p>
          <pre>{`oversaturated colors, overexposed, static frame, blurry details, subtitles, worst quality, low quality, deformed, extra fingers, poorly drawn hands, poorly drawn face, malformed limbs, fused fingers, frozen motion`}</pre>
          <ul>
            <li>If the face might change: face changing, identity drift</li>
            <li>If people wander in: extra people appearing</li>
            <li>If the frame shakes: camera shake, jitter / if it flickers: flickering</li>
          </ul>
        </>
      )}

      <h2 id="mistakes">{ko ? "흔한 실수" : "Common mistakes"}</h2>
      <div className="not-prose my-4 overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-line text-left font-mono text-xs text-faint">
              <th className="py-2 pr-4 font-normal">{ko ? "실수" : "Mistake"}</th>
              <th className="py-2 pr-4 font-normal">{ko ? "결과" : "What happens"}</th>
              <th className="py-2 font-normal">{ko ? "이렇게" : "Instead"}</th>
            </tr>
          </thead>
          <tbody>
            {MISTAKES[locale].map(([m, r, f]) => (
              <tr key={m} className="border-b border-border align-top">
                <td className="py-3 pr-4 text-text">{m}</td>
                <td className="py-3 pr-4 text-muted">{r}</td>
                <td className="py-3 text-accent">{f}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h2 id="examples">{ko ? "Wan 2.2 프롬프트 예시" : "Wan 2.2 prompt examples"}</h2>
      {EXAMPLES.map((e) => {
        const l = ko ? e.ko : e.en;
        return (
          <div key={e.prompt}>
            <h3>{l.title}</h3>
            <p>
              {ko ? "요청" : "Request"}: {l.req}
            </p>
            <pre>{e.prompt}</pre>
            <p className="text-sm">{ko ? "부정 프롬프트" : "Negative prompt"}</p>
            <pre>{e.negative}</pre>
          </div>
        );
      })}

      <h2 id="faq">{ko ? "자주 묻는 질문" : "FAQ"}</h2>
      {FAQ[locale].map((f) => (
        <div key={f.q}>
          <h3>{f.q}</h3>
          <p>{f.a}</p>
        </div>
      ))}

      <AdSlot placement="guide" media="narrow" />

      <h2>{ko ? "E2P.AI로 더 빠르게" : "Faster with E2P.AI"}</h2>
      <p>
        {ko
          ? "매번 단어 수와 동작 개수를 맞추기 번거롭다면, E2P.AI가 사진 한 장과 요청 한 줄로 위 형식의 프롬프트와 부정 프롬프트를 함께 써 줍니다. 사진에 보이는 건 빼고 움직임·카메라·유지할 것을 채웁니다."
          : "If trimming words and counting actions every time gets tedious, E2P.AI writes this format for you, negative prompt included, from one photo and one line of request. It leaves out what the photo shows and fills in motion, camera and what should stay."}
      </p>
      <p>
        <LocaleLink href="/generate/wan">{ko ? "E2P.AI로 Wan 2.2 프롬프트 만들기 →" : "Make a Wan 2.2 prompt with E2P.AI →"}</LocaleLink>
      </p>
      <p>
        <LocaleLink href="/convert">
          {ko ? "이미 만든 MiniMax H3 프롬프트를 Wan 2.2 형식으로 바꾸려면 변환기를 쓰세요 →" : "Have a MiniMax H3 prompt? Convert it to Wan 2.2 in the converter →"}
        </LocaleLink>
      </p>
      <p className="mt-6 text-xs">
        {ko
          ? "E2P.AI가 자체적으로 정리한 작성 팁입니다. Wan은 각 권리자의 상표이며, 모델 이름은 설명 목적으로만 사용합니다."
          : "These are E2P.AI's own writing tips. Wan is a trademark of its respective owner and is used descriptively only."}
      </p>
    </DocPage>
  );
}
