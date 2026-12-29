import type { Locale } from "@/lib/i18n/config";

/**
 * 메인 화면 "이미지 → 프롬프트 → 영상" 쇼케이스.
 * 이미지·영상 파일을 public/showcase/ 에 넣고 아래 경로를 채우면 자리 표시 대신 실제 파일이 나온다.
 * (예: image: "/showcase/1-image.jpg", video: "/showcase/1-video.mp4")
 * 실제 인물이 나오면 본인 또는 사용 동의를 받은 사진·영상만 쓴다.
 */
/** 메인 "지원 모델" 목록. 모델명은 설명 목적으로만 쓴다(제휴 아님). 지원 시작하면 live: true */
export const MODELS: { name: string; modes: ("i2v" | "t2i" | "i2i" | "t2v")[]; live: boolean; /** /guide/<slug> 모델별 가이드 (있으면) */ guide?: string }[] = [
  { name: "MiniMax H3", modes: ["i2v"], live: true, guide: "minimax-h3" },
  { name: "Wan 2.2", modes: ["i2v"], live: true, guide: "wan-2-2" },
  { name: "FLUX", modes: ["t2i", "i2i"], live: false },
  { name: "Krea", modes: ["t2i"], live: false },
  { name: "Qwen Image", modes: ["t2i", "i2i"], live: false },
];

export type ShowcaseItem = {
  /** 이미지 불러오기에 쓰는 이름 (/generate/h3?example=chef) */
  id: string;
  /** 예시 페이지 주소 (/examples/<slug>). 공개한 뒤에는 바꾸지 않는다. 페이지 글은 lib/example-pages.ts */
  slug: string;
  title: { ko: string; en: string };
  image: string;
  /** 끝 이미지 (시작·끝 이미지로 만든 예시) */
  imageEnd?: string;
  thumb: string;
  video: string;
  /** 가로 화면(16:9). 없으면 세로(9:16) */
  wide?: boolean;
  /** 사용자가 적은 한 줄 (언어별) */
  request: { ko: string; en: string };
  /** E2P가 만든 프롬프트 (영어). 영상을 만들 때 실제로 넣은 글 그대로 */
  prompt: string;
};

export const examplePath = (x: ShowcaseItem) => `/examples/${x.slug}`;

/** 시작·끝 이미지 예시와 로그인한 사람은 생성기로, 나머지는 메인의 로그인 없는 체험으로 보낸다 */
export const tryHref = (x: ShowcaseItem, locale: Locale, trial: boolean) =>
  trial && !x.imageEnd ? `/${locale}?example=${x.id}` : `/${locale}/generate/h3?example=${x.id}`;

/** 예시 추가: public/showcase/에 파일을 넣고 여기에 한 칸, lib/example-pages.ts에 페이지 글을 더한다. 첫 화면은 앞의 4개, /examples는 전부 보여준다 */
export const SHOWCASE: ShowcaseItem[] = [
  {
    // AI로 만든 예시 이미지(실존 인물 없음) → E2P 프롬프트 → MiniMax H3 결과 영상(소리 제거, 재인코딩)
    id: "car",
    slug: "sports-car-drive-by",
    title: { ko: "해안도로의 스포츠카", en: "Sports car on the coast" },
    thumb: "/showcase/car-thumb.webp",
    image: "/showcase/1-image.jpg",
    video: "/showcase/1-video.mp4",
    request: { ko: "차가 카메라를 스치듯이 움직인다", en: "The car moves past the camera, almost grazing it" },
    prompt: `For the target video, at 0.00 seconds into the target video, <Picture 1> (from [Shot 1]) is fully referenced.

integrated_multimodal_description: [Shot 1] 3D CG, a black sports car with orange stripes. A full-body shot with the car positioned in the lower center, moving along a curved road that leads the eye toward the horizon. A winding coastal road at sunset. Warm golden hour light from the sunset. The camera pushes in at fast speed. The black sports car with orange stripes accelerates along the curved road, its tires humming against the asphalt. Then, the car swerves slightly as it rounds a bend, passing extremely close to the lens with a sudden rush of air and sound. Finally, the car speeds away into the distance toward the horizon, leaving a faint trail of dust behind it.

overall_soundscape: The high-pitched roar of a powerful engine accelerating, the loud whoosh of air as the car passes the camera, and the rhythmic sound of tires on a paved road. Distant waves crash against the cliffs below.

non_diegetic_music: N/A`,
  },
  {
    id: "raincoat",
    slug: "turn-around-and-smile",
    title: { ko: "비 오는 밤거리", en: "Rainy night street" },
    image: "/showcase/raincoat-image.jpg",
    thumb: "/showcase/raincoat-thumb.webp",
    video: "/showcase/raincoat-video.mp4",
    wide: true,
    request: { ko: "뒤돌아서 후드를 벗고 미소 짓는다", en: "She turns around, pulls down her hood and smiles" },
    prompt: `For the target video, at 0.00 seconds into the target video, <Picture 1> (from [Shot 1]) is fully referenced.

integrated_multimodal_description: [Shot 1] Live-action, the woman in <Picture 1> with dark hair wears an orange hooded raincoat and a dark shoulder bag. A medium waist-up shot frames her in the foreground center, with the street receding into the background. A city street at night during rain, with wet asphalt reflecting neon lights. Artificial city lights and neon signs create colorful reflections on the wet ground. The camera rotates around her in an arc shot at slow speed. [0s-3s] The woman begins to turn her body around from her back-facing position toward the camera. As she rotates, she reaches up with both hands to the edges of her orange hood. [3s-6s] She pulls the hood down from her head, letting it rest against her shoulders. Her dark hair settles around her face as the movement completes. [6s-8s] She settles into a facing position and offers a bright smile toward the camera, her shoulders relaxing as she stands in the rain.

overall_soundscape: The steady rhythmic patter of rain falling on the pavement and the raincoat, the distant hum of city traffic, and the splashing of car tires through puddles. A soft rustle of the raincoat fabric is heard as she moves her arms.

non_diegetic_music: N/A`,
  },
  {
    id: "chef",
    slug: "chef-pan-flame",
    title: { ko: "주방의 요리사", en: "Chef at the stove" },
    image: "/showcase/chef-image.jpg",
    thumb: "/showcase/chef-thumb.webp",
    video: "/showcase/chef-video.mp4",
    wide: true,
    request: { ko: "팬을 흔들자 불길이 확 치솟는다", en: "He tosses the pan and flames burst up" },
    prompt: `For the target video, at 0.00 seconds into the target video, <Picture 1> (from [Shot 1]) is fully referenced.

integrated_multimodal_description: [Shot 1] Live-action, the man in <Picture 1> with short grey hair wears an orange apron over a dark grey button-down shirt and holds a frying pan over a gas stove. A medium waist-up shot with the subject positioned on the left side of the frame. A professional kitchen at night. Warm, dramatic lighting from the stove flame and overhead kitchen lights. The camera stays static. [0s-2s] The man grips the handle of the pan firmly and performs a quick, upward flicking motion with his wrist. [2s-5s] A burst of bright orange flames erupts from the pan as the food is tossed, casting a strong, flickering glow across his face and the surrounding kitchen equipment.

overall_soundscape: The loud, rhythmic whoosh of a sudden flame burst, the sizzling sound of food in a hot pan, and the low hum of a professional kitchen ventilation system.

non_diegetic_music: N/A`,
  },
  {
    id: "sketch",
    slug: "sketch-to-real-car",
    title: { ko: "스케치가 진짜 차로", en: "Sketch to real car" },
    image: "/showcase/sketch-image.jpg",
    imageEnd: "/showcase/sketch-end.jpg",
    thumb: "/showcase/sketch-thumb.webp",
    video: "/showcase/sketch-video.mp4",
    wide: true,
    request: { ko: "연필 스케치에 색이 차오르며 진짜 자동차로 변한다", en: "Color fills the pencil sketch and it turns into a real car" },
    prompt: `How the reference pictures align with the target video — Picture 1 (from Shot 1) aligns with the 0.00-second mark of the target video; Picture 2 (from Shot 1) aligns with the 5.00-second mark of the target video.

integrated_multimodal_description: [Shot 1] Illustrated in the same art style as <Picture 1>, a vintage coupe car drawn in pencil lines. A side profile view of the car, centered in the frame. A plain white background. Soft shading suggesting light from the top left. The scene transitions from a plain white background to a bright white studio with soft lighting, and the pencil sketch transforms into a real orange vintage coupe car. The camera pans right and tilts slightly as the perspective shifts from a side profile to a three-quarter angle. [0s-1s] Vibrant orange paint rapidly flows into the pencil lines, filling the body of the car from front to back. [1s-4s] The sketch texture smooths out into a glossy, real orange metal surface, and the car's form solidifies into a real vintage coupe. [4s-5s] The headlights suddenly switch on with a bright glow, and the car settles into its final position in the studio. The shot ends on the final frame shown in <Picture 2>.

overall_soundscape: The rapid, rhythmic scratching of a pencil being replaced by a smooth, rushing liquid sound, followed by a heavy mechanical click and the hum of electricity as the headlights turn on.

non_diegetic_music: N/A`,
  },
];

/**
 * 생성기 "샘플 결과 보기": 이미지를 올리기 전에 모델별 결과 모양을 미리 보여준다.
 * AI를 부르지 않고 미리 만들어 둔 결과만 보여준다 (크레딧·기록 없음). 이미지·요청은 SHOWCASE[0]과 같다.
 * H3는 메인 쇼케이스 프롬프트, Wan 2.2는 같은 요청을 Wan 형식(assembleWan)으로 조립한 것.
 */
export const SAMPLES: Record<string, { image: string; request: { ko: string; en: string }; prompt: string; negativePrompt?: string }> = {
  "minimax-h3-i2v": { image: SHOWCASE[0].image, request: SHOWCASE[0].request, prompt: SHOWCASE[0].prompt },
  "wan22-i2v": {
    image: SHOWCASE[0].image,
    request: SHOWCASE[0].request,
    prompt: "The black sports car accelerates along the curved coastal road toward the camera. It swerves slightly through the bend and passes extremely close to the lens in a rush of motion. It speeds away into the distance toward the horizon, leaving a faint trail of dust. The camera stays low at the roadside, then pans to follow the car as it rushes past.",
    negativePrompt: "oversaturated colors, overexposed, static frame, blurry details, subtitles, text overlay, worst quality, low quality, JPEG artifacts, deformed, extra fingers, poorly drawn hands, poorly drawn face, malformed limbs, fused fingers, frozen motion, cluttered background, three legs, crowded background, walking backwards, camera shake, jitter, background changing, warping background",
  },
};
