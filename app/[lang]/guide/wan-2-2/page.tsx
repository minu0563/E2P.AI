import { AdSlot } from "@/components/ad-slot";
import type { Metadata } from "next";
import { JsonLd } from "@/components/json-ld";
import { breadcrumbJsonLd, localePath, pageMeta, siteUrl } from "@/lib/seo";
import Link from "next/link";
import { DocPage } from "@/components/doc-page";
import { getLocale } from "@/lib/i18n";

const PATH = "/guide/wan-2-2";
const META = {
  ko: {
    title: "Wan 2.2 프롬프트 가이드",
    description: "Wan 2.2 이미지→영상(i2v) 프롬프트 쓰는 법: 장면·동작·카메라 순서, 길이, 부정 프롬프트, 실제 예시와 무료 생성기.",
  },
  en: {
    title: "Wan 2.2 Prompt Guide",
    description: "How to write Wan 2.2 image-to-video prompts: scene, motion and camera order, length, negative prompts, real examples and a free generator.",
  },
};

export async function generateMetadata(): Promise<Metadata> {
  return pageMeta(PATH, META);
}

/** 검색 결과용: 이동 경로 + 글 정보 */
function guideJsonLd(locale: "ko" | "en") {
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
  ];
}

/** 예시는 E2P.AI가 직접 작성 (공식 문서 문장 복사 금지) */
const EXAMPLES = [
  {
    ko: { title: "바람 부는 해변", req: "바다 쪽으로 돌아서며 머리카락을 넘긴다" },
    en: { title: "Windy beach", req: "Turns toward the sea and brushes her hair back" },
    prompt:
      "The woman in the white linen dress turns slowly toward the sea, then lifts her right hand and brushes the windblown hair away from her face. Her dress ripples in the breeze. The camera stays fixed.",
  },
  {
    ko: { title: "자동차 출발", req: "차가 빠르게 출발해 커브를 돈다, 카메라가 따라간다" },
    en: { title: "Car pulling away", req: "The car speeds off around the bend, camera follows" },
    prompt:
      "The red sports car accelerates quickly from a standstill, its rear tires kicking up dust, then leans into the curve and races away down the road. The camera tracks alongside the car at fast speed.",
  },
];

export default async function Wan22GuidePage() {
  const locale = await getLocale();
  const ko = locale === "ko";
  return (
    <DocPage
      rails="both"
      title={META[locale].title}
      lead={
        ko
          ? "Wan 2.2 이미지→영상은 사진이 인물·장면·화풍을 이미 정해 줍니다. 그래서 사진에 보이는 걸 다시 설명하기보다, 짧은 영어 한 단락으로 무엇이 어떻게 움직이는지만 쓰는 게 잘 먹힙니다."
          : "In Wan 2.2 image-to-video, the photo already fixes the subject, scene and style. Short English paragraphs that only say what moves and how work better than re-describing the photo."
      }
    >
      <JsonLd data={guideJsonLd(locale)} />
      <h2>{ko ? "E2P.AI로 Wan 2.2 프롬프트 만들기" : "Make a Wan 2.2 prompt with E2P.AI"}</h2>
      <ol>
        {ko ? (
          <>
            <li>생성기에서 Wan 2.2 탭을 고르고 사진을 올립니다.</li>
            <li>원하는 움직임을 한 줄로 적습니다. 예: “천천히 돌아서서 손을 흔든다”.</li>
            <li>만들어진 프롬프트와 부정 프롬프트를 복사해 ComfyUI 등에 붙여 넣습니다. 결과 화면에 길이에 맞는 프레임 수도 함께 안내합니다.</li>
          </>
        ) : (
          <>
            <li>Pick the Wan 2.2 tab in the generator and upload a photo.</li>
            <li>Describe the motion in one line, e.g. “slowly turns around and waves”.</li>
            <li>Copy the prompt and negative prompt into ComfyUI or your tool. The result also shows the frame count for your clip length.</li>
          </>
        )}
      </ol>
      <p>
        <Link href="/generate/wan">{ko ? "Wan 2.2 프롬프트 생성기 열기 →" : "Open the Wan 2.2 prompt generator →"}</Link>
      </p>
      <p>
        <Link href="/convert">{ko ? "MiniMax H3용으로 만든 프롬프트가 이미 있으면 변환기에서 Wan 2.2 형식으로 바꿀 수 있습니다 →" : "Already have a MiniMax H3 prompt? Convert it to the Wan 2.2 format in the converter →"}</Link>
      </p>

      {ko ? (
        <>
          <h2>Wan 2.2 프롬프트 작성 팁</h2>
          <h3>1. 짧게, 영어로, 움직임 위주</h3>
          <ul>
            <li>영어 한 단락, 100단어 안쪽이 적당합니다. 길게 쓸수록 뒤쪽 내용이 무시되기 쉽습니다.</li>
            <li>사진에 이미 보이는 옷·배경·조명을 다시 나열하지 않습니다. 피사체는 “흰 원피스를 입은 여성”처럼 짧게만 가리킵니다.</li>
            <li>바꾸고 싶은 것(배경·복장 등)이 있을 때만 그 변화를 한 문장으로 씁니다.</li>
          </ul>
          <h3>2. 동작은 적게, 순서대로</h3>
          <ul>
            <li>기본 길이는 약 5초입니다. 이 안에 동작 1~2개가 자연스럽고, 많아야 3개입니다.</li>
            <li>‘먼저 ~하고, 그다음 ~’처럼 순서를 분명히 하고, 방향과 속도(천천히, 빠르게)를 붙입니다.</li>
          </ul>
          <h3>3. 카메라는 한 문장</h3>
          <ul>
            <li>고정, 천천히 다가가기, 멀어지기, 좌우로 돌기, 따라가기 중 하나를 한 문장으로 씁니다.</li>
            <li>움직이지 않길 원하면 “카메라는 고정”이라고 분명히 적습니다.</li>
          </ul>
          <h3>4. 원치 않는 것은 본문에 긍정문으로</h3>
          <ul>
            <li>“다른 사람이 나오지 않는다”보다 “화면에는 그 여성 한 명만 있다”처럼 원하는 상태를 씁니다.</li>
            <li>빠른 생성 설정(Lightning 계열 LoRA, CFG 1)에서는 부정 프롬프트가 거의 적용되지 않기 때문입니다.</li>
          </ul>
          <h3>5. 부정 프롬프트</h3>
          <p>
            E2P.AI는 흔한 결함(흐림, 깜빡임, 손가락·팔다리 변형, 정지 화면 등)을 막는 기본 부정 프롬프트를 함께 만들어 줍니다. 일반 설정(CFG 1보다 큼)에서 쓰면
            효과가 있습니다.
          </p>
          <h3>6. 길이와 프레임 수</h3>
          <p>
            Wan 2.2 이미지→영상(A14B)은 초당 16프레임이 기본이라 5초는 81프레임입니다. 5B 모델은 초당 24프레임이라 5초가 121프레임입니다. 워크플로의 프레임 수를
            길이에 맞춰 주세요.
          </p>
        </>
      ) : (
        <>
          <h2>Wan 2.2 prompt tips</h2>
          <h3>1. Short, English, motion first</h3>
          <ul>
            <li>One English paragraph of about 100 words or fewer. The longer it gets, the more the end tends to be ignored.</li>
            <li>Don’t re-list the outfit, background or lighting already in the photo. Refer to the subject briefly, e.g. “the woman in the white dress”.</li>
            <li>Only when you want something to change (background, outfit), describe that change in one sentence.</li>
          </ul>
          <h3>2. Few actions, in order</h3>
          <ul>
            <li>The default clip is about 5 seconds. One or two actions fit naturally; three at most.</li>
            <li>Make the order clear (“first…, then…”) and add direction and speed (slowly, quickly).</li>
          </ul>
          <h3>3. One sentence for the camera</h3>
          <ul>
            <li>Pick one: fixed, slow push-in, pull-back, pan, or tracking, and write it as one sentence.</li>
            <li>If you want no camera movement, say so explicitly: “The camera stays fixed.”</li>
          </ul>
          <h3>4. Say what you want, positively</h3>
          <ul>
            <li>Write “only the woman is in the frame” rather than “no other people appear”.</li>
            <li>With fast settings (Lightning-style LoRAs at CFG 1), the negative prompt has little effect, so the main prompt has to carry it.</li>
          </ul>
          <h3>5. Negative prompt</h3>
          <p>
            E2P.AI also writes a negative prompt against common defects (blur, flicker, warped fingers or limbs, frozen frames, and so on). It works when you
            sample with CFG above 1.
          </p>
          <h3>6. Length and frame count</h3>
          <p>
            Wan 2.2 image-to-video (A14B) runs at 16 fps by default, so 5 seconds is 81 frames. The 5B model runs at 24 fps, so 5 seconds is 121 frames. Set the
            frame count in your workflow to match.
          </p>
        </>
      )}

      <h2>{ko ? "Wan 2.2 프롬프트 예시" : "Wan 2.2 prompt examples"}</h2>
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

      <AdSlot placement="guide" media="narrow" />

      <p className="mt-8">
        <Link href="/generate/wan">{ko ? "Wan 2.2 프롬프트 직접 만들어 보기 →" : "Make your own Wan 2.2 prompt →"}</Link>
      </p>
      <p className="mt-6 text-xs">
        {ko
          ? "E2P.AI가 자체적으로 정리한 작성 팁입니다. Wan은 각 권리자의 상표이며, 모델 이름은 설명 목적으로만 사용합니다. E2P.AI는 해당 모델 제공사와 제휴 관계가 아닙니다."
          : "These are E2P.AI's own writing tips. Wan is a trademark of its respective owner and is used descriptively only. E2P.AI is not affiliated with the model provider."}
      </p>
    </DocPage>
  );
}
