import { AdSlot } from "@/components/ad-slot";
import type { Metadata } from "next";
import { JsonLd } from "@/components/json-ld";
import { breadcrumbJsonLd, localePath, pageMeta, siteUrl } from "@/lib/seo";
import { LocaleLink } from "@/components/locale-link";
import { DocPage } from "@/components/doc-page";
import { GuideToc, PromptAnatomy } from "@/components/guide-motion";
import { getLocale } from "@/lib/i18n";

const PATH = "/guide/minimax-h3";
const META = {
  ko: {
    title: "MiniMax H3 프롬프트 작성법과 예시",
    description:
      "MiniMax H3 이미지→영상 프롬프트 작성법. 정렬 문장과 세 칸 형식, 시간 구간, 카메라, 소리·대사 쓰는 법과 실제 예시.",
  },
  en: {
    title: "MiniMax H3 Prompt Guide with Examples",
    description:
      "How to write MiniMax H3 image-to-video prompts: the alignment line and three-field format, timed segments, camera, sound and dialogue, with real examples.",
  },
};

export async function generateMetadata(): Promise<Metadata> {
  return pageMeta(PATH, META);
}

type L = "ko" | "en";

/** 해부도에 쓰는 H3 프롬프트. text를 이어 붙이면 프롬프트 전체가 된다. 설명은 "H3에서 이 줄의 역할 + 직접 쓸 때" */
const ANATOMY: { text: string; title: Record<L, string>; note: Record<L, string> }[] = [
  {
    text: "For the target video, at 0.00 seconds into the target video, <Picture 1> (from [Shot 1]) is fully referenced.\n\n",
    title: { ko: "정렬 문장", en: "Alignment line" },
    note: {
      ko: "H3에 \"올린 사진(<Picture 1>)이 영상 0초의 첫 프레임\"이라고 알려 주는 문장입니다. 직접 쓸 때도 한 글자도 바꾸지 말고 맨 앞에 그대로 넣으세요.",
      en: "Tells H3 that your photo (<Picture 1>) is the first frame at 0 s. When writing by hand, put it first and don't change a word.",
    },
  },
  {
    text: "integrated_multimodal_description: [Shot 1] Live-action, the woman in <Picture 1> with long wavy brown hair wears a white linen shirt. ",
    title: { ko: "스타일과 인물", en: "Style and subject" },
    note: {
      ko: "장면 칸은 [Shot 1]로 시작합니다. 실사면 Live-action, 그림이면 \"Illustrated in the same art style as <Picture 1>\"로 화풍을 고정하고, 인물은 \"the woman in <Picture 1>\"처럼 사진을 가리킨 뒤 머리·복장만 몇 단어로 씁니다. 얼굴 생김새는 쓰지 마세요. 쓰면 얼굴이 바뀝니다.",
      en: "The scene field starts with [Shot 1]. Use Live-action for photos or \"Illustrated in the same art style as <Picture 1>\" for art, then point to the person (\"the woman in <Picture 1>\") and add hair and outfit in a few words. Skip facial features: describing them changes the face.",
    },
  },
  {
    text: "A waist-up shot frames her in the center of the frame. A sandy beach at sunset. Warm, low sunlight from the left. ",
    title: { ko: "구도 · 장소 · 조명", en: "Framing · Place · Light" },
    note: {
      ko: "사진에 보이는 구도, 장소, 빛을 한 문장씩 짧게 씁니다. 길게 다시 묘사하면 H3가 사진을 이어 가지 않고 새 장면을 만들 수 있습니다.",
      en: "One short sentence each for the framing, place and light you see in the photo. Re-describing the photo at length can make H3 build a new scene instead of continuing it.",
    },
  },
  {
    text: "The camera stays static. ",
    title: { ko: "카메라", en: "Camera" },
    note: {
      ko: "카메라는 문장 하나로 따로 씁니다. 움직이지 않으려면 \"The camera stays static.\" 움직임은 아래 \"카메라 문법\"을 참고하세요.",
      en: "Write the camera as one separate sentence. For no movement: \"The camera stays static.\" For moves, see \"Camera grammar\" below.",
    },
  },
  {
    text: "[0s-4s] She takes a breath and starts jogging along the wet sand, arms swinging loosely. [4s-8s] She slows to a stop and looks back over her shoulder.\n\n",
    title: { ko: "동작 구간", en: "Action segments" },
    note: {
      ko: "동작은 [0s-4s]처럼 구간으로 나눠 순서와 타이밍을 정합니다. 구간 하나에 동작 한두 개가 알맞고, 첫 구간은 0초부터 바로 움직이게 쓰세요.",
      en: "Split actions into segments like [0s-4s] to fix order and timing. One or two actions per segment works best, and the first segment should start moving at 0 s.",
    },
  },
  {
    text: "overall_soundscape: Waves rolling onto the shore, a light wind, and soft footsteps on wet sand.\n\n",
    title: { ko: "소리", en: "Sound" },
    note: {
      ko: "환경음, 동작 소리, 숨소리 같은 소리만 한 문단으로 씁니다. 대사와 음악은 여기에 쓰지 않습니다. 사진에 없는 사람 목소리를 쓰면 영상에 사람이 생길 수 있습니다.",
      en: "Only ambient, action and breathing sounds, in one paragraph. No dialogue or music here. Mentioning voices of people not in the photo can add people to the video.",
    },
  },
  {
    text: "non_diegetic_music: N/A",
    title: { ko: "배경 음악", en: "Background music" },
    note: {
      ko: "인물이 듣지 못하는 배경 음악 칸입니다. 필요 없으면 N/A, 넣을 때는 \"sad\", \"epic\" 같은 분위기 말 대신 악기·템포·리듬으로 씁니다.",
      en: "Music the characters can't hear. Use N/A if you don't need it; otherwise describe instruments, tempo and rhythm rather than mood words like \"sad\" or \"epic\".",
    },
  },
];

/** 실제 생성기 형식의 예시 (E2P.AI가 직접 작성) */
const EXAMPLES = [
  {
    ko: { title: "비 오는 밤거리", req: "우산을 쓰고 앞으로 걸어온다, 카메라가 따라간다" },
    en: { title: "Rainy street at night", req: "Walks forward under an umbrella, camera follows" },
    prompt: `For the target video, at 0.00 seconds into the target video, <Picture 1> (from [Shot 1]) is fully referenced.

integrated_multimodal_description: [Shot 1] Live-action, the man in <Picture 1> with short black hair wears a dark wool coat and holds a black umbrella. A full-body shot frames him in the center of a narrow street. A city street at night after rain. Neon signs reflect on the wet asphalt. The camera tracks backward in front of him at slow speed. [0s-4s] He walks steadily toward the camera, the umbrella tilted slightly forward. [4s-8s] He stops, lifts the umbrella a little and looks up at the sky.

overall_soundscape: Steady rain tapping on the umbrella, footsteps splashing on wet pavement, and distant traffic.

non_diegetic_music: N/A`,
  },
  {
    ko: { title: "대사 한 줄", req: "컵을 들어 한 모금 마시고 말한다 / 대사: 오늘 날씨 좋다." },
    en: { title: "One line of dialogue", req: "Takes a sip and speaks / Dialogue: 오늘 날씨 좋다." },
    prompt: `For the target video, at 0.00 seconds into the target video, <Picture 1> (from [Shot 1]) is fully referenced.

integrated_multimodal_description: [Shot 1] Live-action, the woman in <Picture 1> with shoulder-length black hair wears a cream cardigan and holds a ceramic mug. A medium shot frames her at a balcony railing. An apartment balcony on a clear morning. Bright, even morning sunlight. The camera stays static. [0s-4s] She lifts the mug, takes a small sip and lowers it to chest height. [4s-8s] She rests her free hand on the railing and breathes in. The woman in <Picture 1> (S1), in a calm mid-pitched voice, says: <d>[Korean] 오늘 날씨 좋다.</d>

overall_soundscape: Light wind across the balcony, birds chirping and distant city traffic.

non_diegetic_music: N/A`,
  },
];

const FAQ: Record<L, { q: string; a: string }[]> = {
  ko: [
    {
      q: "MiniMax H3 프롬프트는 영어로 써야 하나요?",
      a: "형식에 쓰는 칸 이름과 서술은 영어로 쓰는 편이 안정적입니다. 대사만은 원하는 언어 그대로 <d>[Korean] 안녕하세요.</d>처럼 언어 표시를 붙여 넣습니다.",
    },
    {
      q: "사진 속 배경이나 옷을 바꿀 수 있나요?",
      a: "네. 장면 서술은 사진 그대로 쓰고, 그 뒤에 \"The scene then transitions to a rainy street at night.\"처럼 바뀌는 내용을 한 문장으로 덧붙입니다. 머리·복장 서술을 남겨 두면 같은 인물로 이어지기 쉽습니다.",
    },
    {
      q: "첫 장면과 마지막 장면을 둘 다 정할 수 있나요?",
      a: "네. 사진 두 장을 넣고 정렬 문장을 두 장용으로 바꾼 뒤, 동작 마지막에 \"The shot ends on the final frame shown in <Picture 2>.\"를 붙입니다. 자세한 내용은 위 \"시작·끝 이미지\"를 보세요.",
    },
  ],
  en: [
    {
      q: "Do MiniMax H3 prompts have to be in English?",
      a: "The field names and descriptions work most reliably in English. Dialogue can stay in any language, tagged like <d>[Korean] 안녕하세요.</d>.",
    },
    {
      q: "Can I change the background or the outfit?",
      a: "Yes. Describe the photo as it is, then add one sentence for the change, e.g. \"The scene then transitions to a rainy street at night.\" Keeping the hair and outfit description helps the same person carry through.",
    },
    {
      q: "Can I set both the first and last frame?",
      a: "Yes. Attach two photos, use the two-picture alignment line, and end the actions with \"The shot ends on the final frame shown in <Picture 2>.\" See \"Start and end frames\" above.",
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
      ["MiniMax H3", PATH],
    ]),
    {
      "@context": "https://schema.org",
      "@type": "TechArticle",
      headline: m.title,
      description: m.description,
      inLanguage: locale,
      url: `${base}${localePath(locale, PATH)}`,
      about: { "@type": "SoftwareApplication", name: "MiniMax H3" },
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

/** 카메라 문법: 움직임 이름 (H3 공식 동작 이름) */
const CAMERA_MOVES = [
  ["Static Shot", "고정", "Static"],
  ["Push In / Pull Out", "다가가기 / 멀어지기", "Move closer / away"],
  ["Zoom In / Zoom Out", "확대 / 축소", "Zoom"],
  ["Pan Left / Pan Right", "좌우로 돌리기", "Turn left / right"],
  ["Truck Left / Truck Right", "좌우로 이동", "Slide left / right"],
  ["Tilt Up / Tilt Down", "위아래로 기울이기", "Tilt up / down"],
  ["Pedestal Up / Pedestal Down", "위아래로 올라가기·내려가기", "Rise / lower"],
  ["Tracking Shot", "따라가기", "Follow the subject"],
  ["Arc Shot", "주위 돌기", "Circle around"],
  ["POV", "1인칭 시점", "Point of view"],
] as const;

/** 흔한 실수 */
const MISTAKES: Record<L, [string, string, string][]> = {
  ko: [
    ["사진 속 장면을 길게 다시 묘사한다", "H3가 사진을 이어 가지 않고 새 장면을 만든다", "구도·장소·조명은 한 문장씩만"],
    ["얼굴 생김새·표정을 자세히 쓴다", "사진 속 얼굴이 바뀐다", "머리·복장만 쓰고, 표정은 꼭 필요할 때만"],
    ["\"가만히 서 있다\"로 시작한다", "동작이 영상 끝으로 밀린다", "첫 구간부터 움직임을 쓴다"],
    ["소리 칸에 대사나 음악을 쓴다", "엉뚱한 소리가 나거나 음악이 섞인다", "대사는 <d> 표기로, 음악은 음악 칸에"],
    ["사진에 없는 사람의 목소리를 소리 칸에 쓴다", "영상에 그 사람들이 생긴다", "원할 때만 쓴다"],
    ["구간 하나에 동작을 여러 개 넣는다", "동작이 빠지거나 너무 빨라진다", "구간당 한두 개"],
  ],
  en: [
    ["Re-describing the photo at length", "H3 builds a new scene instead of continuing the photo", "One sentence each for framing, place and light"],
    ["Detailed facial features or expressions", "The face from the photo changes", "Hair and outfit only; expressions only when needed"],
    ["Starting with \"stands still\"", "The action gets pushed to the end", "Start moving in the first segment"],
    ["Dialogue or music in the sound field", "Odd sounds or unwanted music", "Dialogue in <d> tags, music in the music field"],
    ["Voices of people not in the photo", "Those people appear in the video", "Only when you want them"],
    ["Many actions in one segment", "Actions get dropped or rushed", "One or two per segment"],
  ],
};

export default async function MiniMaxH3GuidePage() {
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
          ? "MiniMax H3 이미지→영상 프롬프트는 정해진 형식이 있습니다. 이 가이드는 그 형식을 직접 쓰는 법과, 사진을 살리면서 원하는 움직임을 얻는 요령을 E2P.AI가 정리한 것입니다."
          : "MiniMax H3 image-to-video prompts follow a set format. This guide from E2P.AI shows how to write that format yourself and how to keep your photo intact while getting the motion you want."
      }
    >
      <JsonLd data={guideJsonLd(locale)} />

      <h2 id="summary">{ko ? "한눈에 보기" : "At a glance"}</h2>
      <ol>
        {ko ? (
          <>
            <li>
              <strong>정해진 형식:</strong> 정렬 문장 한 줄 + 장면·동작, 소리, 배경 음악 세 칸. 영어로 씁니다.
            </li>
            <li>
              <strong>사진은 짧게, 움직임은 자세히:</strong> 사진에 보이는 건 짧게 짚고, 동작은 [0s-4s]처럼 구간으로 나눕니다.
            </li>
            <li>
              <strong>소리와 대사까지 한 프롬프트에:</strong> 환경음, 대사, 배경 음악 칸이 따로 있습니다.
            </li>
          </>
        ) : (
          <>
            <li>
              <strong>Fixed format:</strong> one alignment line plus three fields (scene &amp; action, sound, music), written in English.
            </li>
            <li>
              <strong>Short on the photo, detailed on motion:</strong> touch briefly on what&apos;s in the photo and split actions into segments like [0s-4s].
            </li>
            <li>
              <strong>Sound and dialogue in the same prompt:</strong> ambient sound, dialogue and music each have their place.
            </li>
          </>
        )}
      </ol>

      <h2 id="format">{ko ? "MiniMax H3 프롬프트 구조" : "MiniMax H3 prompt structure"}</h2>
      <p>
        {ko
          ? "H3 프롬프트 하나를 줄별로 나눠 봤습니다. 오른쪽 설명을 내려 가며 읽으면 그 줄이 강조됩니다."
          : "Here is one H3 prompt, line by line. Scroll through the notes and the matching line lights up."}
      </p>
      <PromptAnatomy parts={ANATOMY.map((a) => ({ text: a.text, title: a.title[locale], note: a.note[locale] }))} fullLabel={ko ? "전체 프롬프트 보기" : "Show the full prompt"} />

      <h2 id="write">{ko ? "직접 쓰는 법" : "Writing it yourself"}</h2>
      {ko ? (
        <>
          <h3>1. 동작은 구간으로</h3>
          <ul>
            <li>‘움직인다’보다 ‘카메라 쪽으로 천천히 걸어온다’처럼 동사·방향·속도를 씁니다.</li>
            <li>8초 영상이면 보통 두세 구간이 알맞습니다. 빠른 영상은 첫 동작을 앞 20% 안에 끝내고 동작을 더 넣고, 느린 영상은 구간을 줄여 천천히 움직입니다.</li>
          </ul>
          <pre>{`[0s-2s] She breaks into a run right away. [2s-5s] She stops and turns back. [5s-8s] She waves toward the camera.`}</pre>
        </>
      ) : (
        <>
          <h3>1. Put actions in segments</h3>
          <ul>
            <li>Use verbs with direction and speed: “walks slowly toward the camera” rather than “moves”.</li>
            <li>An 8-second clip usually fits two or three segments. For a fast clip, finish the first action within the first 20% and add more; for a slow one, use fewer segments.</li>
          </ul>
          <pre>{`[0s-2s] She breaks into a run right away. [2s-5s] She stops and turns back. [5s-8s] She waves toward the camera.`}</pre>
        </>
      )}

      <h3>{ko ? "2. 카메라 문법" : "2. Camera grammar"}</h3>
      <p>
        {ko
          ? "카메라 문장은 \"움직임 + (폭) + (속도)\" 순서로 씁니다. 폭은 with small amplitude / with large amplitude, 속도는 at slow speed / at fast speed이고, 보통이면 생략합니다."
          : "Write the camera sentence as \"move + (amplitude) + (speed)\". Amplitude is with small / large amplitude, speed is at slow / fast speed; leave them out for normal."}
      </p>
      <pre>{`The camera pushes in with small amplitude at slow speed.
The camera tracks alongside the car at fast speed.`}</pre>
      <div className="not-prose my-4 overflow-x-auto">
        <table className="w-full text-sm">
          <tbody>
            {CAMERA_MOVES.map(([en, k, e]) => (
              <tr key={en} className="border-b border-border">
                <td className="py-2 pr-4 font-mono text-[12px] whitespace-nowrap text-text">{en}</td>
                <td className="py-2 text-muted">{ko ? k : e}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {ko ? (
        <>
          <h3>3. 소리와 배경 음악</h3>
          <ul>
            <li>
              <code>overall_soundscape</code>: 환경음, 동작 소리, 숨소리만. 대사·노래·음악은 쓰지 않습니다.
            </li>
            <li>
              <code>non_diegetic_music</code>: 필요 없으면 N/A. 넣을 때는 악기·템포·리듬·셈여림으로 씁니다.
            </li>
          </ul>
          <h3>4. 대사</h3>
          <p>
            말하는 사람 뒤에 <code>(S1)</code>, 목소리 묘사, 그리고 <code>&lt;d&gt;[언어] 대사&lt;/d&gt;</code>를 붙입니다. 대사는 번역하지 않고 원문 그대로 씁니다.
            영상 길이에 비해 길면 잘리거나 빨라집니다.
          </p>
          <pre>{`The woman in <Picture 1> (S1), in a calm mid-pitched voice, says: <d>[Korean] 오늘 날씨 좋다.</d>`}</pre>
          <p>입을 다문 채 내레이션으로 넣고 싶으면 이렇게 씁니다.</p>
          <pre>{`The woman in <Picture 1> (S1) says in an off-screen voiceover: <d>[Korean] 오늘 날씨 좋다.</d> while the woman's lips remain completely closed.`}</pre>
          <h3>5. 배경·복장 바꾸기</h3>
          <p>장면 서술은 사진 그대로 두고, 그 뒤에 바뀌는 내용을 한 문장으로 붙입니다. 머리·복장 서술을 남겨 두면 장면이 바뀌어도 같은 인물로 보이기 쉽습니다.</p>
          <pre>{`... A sandy beach at sunset. The scene then transitions to a sunlit classroom, with the same woman standing by the window. The camera stays static. [0s-3s] ...`}</pre>
          <h3>6. 시작·끝 이미지</h3>
          <p>
            사진 두 장(첫 장면, 마지막 장면)을 넣으면 정렬 문장이 두 장용으로 바뀌고, 동작 마지막에 끝 장면 도착 문장을 붙입니다. 두 장면 사이의 움직임 경로를 자세히 쓰는
            것이 핵심입니다.
          </p>
          <pre>{`How the reference pictures align with the target video — Picture 1 (from Shot 1) aligns with the 0.00-second mark of the target video; Picture 2 (from Shot 1) aligns with the 8.00-second mark of the target video.

... The shot ends on the final frame shown in <Picture 2>.`}</pre>
        </>
      ) : (
        <>
          <h3>3. Sound and background music</h3>
          <ul>
            <li>
              <code>overall_soundscape</code>: ambient, action and breathing sounds only. No dialogue, singing or music.
            </li>
            <li>
              <code>non_diegetic_music</code>: N/A if you don&apos;t need it; otherwise instruments, tempo, rhythm and dynamics.
            </li>
          </ul>
          <h3>4. Dialogue</h3>
          <p>
            After the speaker, add <code>(S1)</code>, a voice description and <code>&lt;d&gt;[Language] line&lt;/d&gt;</code>. Keep the line in its original
            language. Long lines for a short clip get cut or rushed.
          </p>
          <pre>{`The woman in <Picture 1> (S1), in a calm mid-pitched voice, says: <d>[Korean] 오늘 날씨 좋다.</d>`}</pre>
          <p>For a voiceover with closed lips:</p>
          <pre>{`The woman in <Picture 1> (S1) says in an off-screen voiceover: <d>[Korean] 오늘 날씨 좋다.</d> while the woman's lips remain completely closed.`}</pre>
          <h3>5. Changing the background or outfit</h3>
          <p>Keep the scene description as the photo shows it, then add one sentence for the change. Keeping the hair and outfit description helps the same person carry through.</p>
          <pre>{`... A sandy beach at sunset. The scene then transitions to a sunlit classroom, with the same woman standing by the window. The camera stays static. [0s-3s] ...`}</pre>
          <h3>6. Start and end frames</h3>
          <p>With two photos (first and last frame), use the two-picture alignment line and end the actions with the arrival sentence. The key is describing the path of motion between the two frames.</p>
          <pre>{`How the reference pictures align with the target video — Picture 1 (from Shot 1) aligns with the 0.00-second mark of the target video; Picture 2 (from Shot 1) aligns with the 8.00-second mark of the target video.

... The shot ends on the final frame shown in <Picture 2>.`}</pre>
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

      <h2 id="examples">{ko ? "MiniMax H3 프롬프트 예시" : "MiniMax H3 prompt examples"}</h2>
      {EXAMPLES.map((e) => {
        const l = ko ? e.ko : e.en;
        return (
          <div key={e.prompt}>
            <h3>{l.title}</h3>
            <p>
              {ko ? "요청" : "Request"}: {l.req}
            </p>
            <pre>{e.prompt}</pre>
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
          ? "이 형식을 매번 손으로 맞추기 번거롭다면, E2P.AI가 사진 한 장과 요청 한 줄로 위 형식의 프롬프트를 써 줍니다. 장면·머리·복장은 사진에서 읽고, 동작 구간·카메라 문법·소리 칸까지 채웁니다."
          : "If matching this format by hand gets tedious, E2P.AI writes it for you from one photo and one line of request. It reads the scene, hair and outfit from the photo and fills in the segments, camera grammar and sound."}
      </p>
      <p>
        <LocaleLink href="/generate/h3">{ko ? "E2P.AI로 MiniMax H3 프롬프트 만들기 →" : "Make a MiniMax H3 prompt with E2P.AI →"}</LocaleLink>
      </p>
      <p>
        <LocaleLink href="/convert">
          {ko ? "이미 만든 프롬프트를 Wan 2.2 형식으로 바꾸려면 변환기를 쓰세요 →" : "Need it in Wan 2.2 format? Use the converter →"}
        </LocaleLink>
      </p>
      <p className="mt-6 text-xs">
        {ko
          ? "E2P.AI가 자체적으로 정리한 작성 팁입니다. MiniMax·H3는 각 권리자의 상표이며, 모델 이름은 설명 목적으로만 사용합니다. E2P.AI는 해당 모델 제공사와 제휴 관계가 아닙니다."
          : "These are E2P.AI's own writing tips. MiniMax and H3 are trademarks of their respective owners and are used descriptively only. E2P.AI is not affiliated with the model provider."}
      </p>
    </DocPage>
  );
}
