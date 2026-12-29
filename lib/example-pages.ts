/**
 * 예시별 페이지(/examples/<slug>)에만 쓰는 글. 화면(클라이언트) 묶음에 들어가지 않게 lib/showcase.ts와 나눠 둔다.
 * - 검색 제목·설명은 예시마다 다르게, 사람들이 찾는 장면을 그대로 적는다.
 * - notes는 영상을 직접 보고 확인한 것만 적는다 (비슷한 말로 채운 페이지는 검색에 색인되지 않는다).
 */
type Text = { ko: string; en: string };
export type ExamplePage = {
  seo: { title: Text; description: Text };
  /** 영상 정보 (구조화 데이터·화면 표시) */
  seconds: number;
  published: string;
  /** 프롬프트에서 볼 점 · 실제 영상에서 나온 것 */
  notes: { prompt: Text; result: Text; tip: Text };
};

export const EXAMPLE_PAGES: Record<string, ExamplePage> = {
  car: {
    seo: {
      title: { ko: "달리는 스포츠카 영상 프롬프트", en: "Sports Car Drive-By Video Prompt" },
      description: {
        ko: "스포츠카가 카메라를 스치고 멀어지는 MiniMax H3 영상 프롬프트 전문과 결과 영상입니다. 시작 이미지와 한 줄 요청도 함께 볼 수 있습니다.",
        en: "The full MiniMax H3 prompt for a sports car that sweeps past the camera and drives away, with the start image, the one-line request and the result.",
      },
    },
    seconds: 4,
    published: "2026-11-25",
    notes: {
      prompt: {
        ko: "움직임을 가속, 카메라 옆을 스침, 멀어짐의 세 단계로 나눠 순서대로 적었습니다. 엔진 소리와 바람 소리도 같은 순서를 따라갑니다.",
        en: "The motion is written as three steps in order: speed up, pass close to the lens, drive away. The engine and wind sounds follow the same order.",
      },
      result: {
        ko: "차가 화면을 가득 채우며 지나간 뒤 뒷모습이 멀어지고, 도로에 옅은 먼지까지 남습니다. 시작 이미지에 없던 차 뒷면은 모델이 새로 그렸습니다.",
        en: "The car fills the frame as it passes, then shrinks into the distance with a faint trail of dust. The rear of the car is not in the start image, so the model made it up.",
      },
      tip: {
        ko: "피사체가 돌아서거나 지나가면 사진에 없던 면이 나옵니다. 그 면의 모양이 중요하면 요청에 함께 적어 주세요.",
        en: "When the subject turns or passes by, you see sides the photo never showed. If they matter, describe them in your request.",
      },
    },
  },
  raincoat: {
    seo: {
      title: { ko: "뒤돌아보며 미소 짓는 영상 프롬프트", en: "Turn Around and Smile Video Prompt" },
      description: {
        ko: "비 오는 밤거리에서 인물이 뒤돌아 후드를 벗고 미소 짓는 MiniMax H3 영상 프롬프트 전문과 결과 영상입니다.",
        en: "The full MiniMax H3 prompt for a person who turns around on a rainy night street, pulls down the hood and smiles, with the start image and the result.",
      },
    },
    seconds: 5,
    published: "2026-12-28",
    notes: {
      prompt: {
        ko: "돌아서기, 후드 벗기, 미소를 시간 구간으로 나눴고, 카메라는 인물 주위를 도는 아크 샷으로 잡았습니다.",
        en: "Turning, pulling down the hood and smiling each get their own time range, while the camera moves around her in an arc.",
      },
      result: {
        ko: "프롬프트는 8초 기준인데 영상은 5초입니다. 세 동작이 모두 들어갔지만 후반이 빠르게 지나갑니다. 카메라가 돌면서 배경도 거리 정면에서 길가 상점 쪽으로 바뀝니다.",
        en: "The prompt is timed for 8 seconds but the video is 5. All three actions made it in, though the second half goes by quickly. As the camera circles, the background shifts from the street ahead to the shops beside it.",
      },
      tip: {
        ko: "동작이 세 개라면 영상 길이를 프롬프트의 시간 구간과 맞추는 편이 좋습니다.",
        en: "With three actions in one shot, set the video length to match the time ranges in the prompt.",
      },
    },
  },
  chef: {
    seo: {
      title: { ko: "요리 불길 영상 프롬프트", en: "Chef Pan Flame Video Prompt" },
      description: {
        ko: "요리사가 팬을 흔들자 불길이 치솟는 MiniMax H3 영상 프롬프트 전문과 결과 영상입니다. 고정 카메라로 동작 하나를 살린 예시입니다.",
        en: "The full MiniMax H3 prompt for a chef who tosses a pan and sends flames up, with the start image and the result. One action, one fixed camera.",
      },
    },
    seconds: 5,
    published: "2026-12-28",
    notes: {
      prompt: {
        ko: "카메라를 고정하고 동작은 팬을 흔드는 것 하나만 남겼습니다. 불길은 2초부터 나오도록 구간을 나눴습니다.",
        en: "The camera is fixed and there is only one action, the toss. The flames are timed to start at two seconds.",
      },
      result: {
        ko: "약 2.5초에 불이 붙고, 끝날 때까지 모양을 바꾸며 타오릅니다. 인물과 주방은 거의 흔들리지 않아 불길에 시선이 모입니다.",
        en: "The pan catches at about 2.5 seconds and the flames keep changing shape until the end. The chef and the kitchen barely move, so your eye stays on the fire.",
      },
      tip: {
        ko: "불, 물, 연기처럼 빠르게 변하는 것이 주인공이면 카메라를 고정해 보세요.",
        en: "When fire, water or smoke is the star of the shot, try keeping the camera still.",
      },
    },
  },
  sketch: {
    seo: {
      title: { ko: "스케치가 실제 차로 변하는 영상 프롬프트", en: "Sketch to Real Car Video Prompt" },
      description: {
        ko: "연필 스케치에 색이 차오르며 실제 자동차로 변하는 MiniMax H3 영상 프롬프트 전문과 결과 영상입니다. 시작 이미지와 끝 이미지를 함께 썼습니다.",
        en: "The full MiniMax H3 prompt that fills a pencil sketch with paint until it becomes a real car, made with a start image and an end image.",
      },
    },
    seconds: 5,
    published: "2026-12-28",
    notes: {
      prompt: {
        ko: "이미지를 두 장 썼습니다. 첫 줄에서 스케치는 0초, 완성된 차는 5초에 맞추고, 그 사이의 변화를 앞에서 뒤로 순서대로 적었습니다.",
        en: "This one uses two images. The first line pins the sketch to 0 seconds and the finished car to 5 seconds, then the prompt describes the change from front to back.",
      },
      result: {
        ko: "보닛부터 주황색이 번져 약 2.5초에 차 전체가 실물로 바뀌고, 3초쯤 전조등이 켜집니다. 프롬프트의 카메라 이동은 거의 나타나지 않았습니다. 두 이미지의 각도가 같기 때문으로 보입니다.",
        en: "Orange spreads from the hood, the whole car is real by about 2.5 seconds, and the headlights come on at around 3. The camera move in the prompt barely shows, most likely because both images share the same angle.",
      },
      tip: {
        ko: "변신 장면은 시작 이미지와 끝 이미지의 구도를 똑같이 맞추면 깔끔하게 이어집니다.",
        en: "For a transformation, keep the framing of the start and end images identical and the change stays clean.",
      },
    },
  },
};
