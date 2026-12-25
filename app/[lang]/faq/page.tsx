import { AdSlot } from "@/components/ad-slot";
import type { Metadata } from "next";
import { pageMeta } from "@/lib/seo";
import { DocPage } from "@/components/doc-page";
import creditConfig from "@/config/credits.json";
import guestConfig from "@/config/guest.json";
import { getLocale } from "@/lib/i18n";

const { signup: SIGNUP, daily: DAILY } = creditConfig;
const CONVERT = creditConfig.cost.convert;
const FIT = { cost: creditConfig.cost.fit, extra: creditConfig.cost.fit_extra, ...creditConfig.fit };
const FREE_BLOCKS = creditConfig.block_fee.free_per_day;
const FREE_CANCELS = creditConfig.cancel_fee.free_per_day;

export async function generateMetadata(): Promise<Metadata> {
  return pageMeta("/faq", {
    ko: { title: "자주 묻는 질문", description: "E2P.AI에 대해 자주 묻는 질문과 답변." },
    en: { title: "FAQ", description: "Common questions and answers about E2P.AI." },
  });
}

const KO = [
  { q: "이미지나 영상을 만들어 주나요?", a: "아니요. E2P는 프롬프트 텍스트만 만듭니다. 결과를 복사해 ComfyUI 등 사용하는 도구에 붙여 넣어 영상을 만드세요." },
  { q: "올린 이미지는 저장되나요?", a: "품질 점검, 문의 대응, 부정 이용 방지를 위해 정해진 기간만 암호화해 보관하고, 기간이 지나면 자동으로 삭제합니다. 모든 이미지는 72시간, 정책 위반으로 처리되지 않은 이미지는 30일입니다. 촬영 위치 등 메타데이터는 지운 뒤 보관하며, AI 학습에는 쓰지 않습니다. 요청 문장과 처리 결과도 서비스 운영과 남용 방지를 위해 기록합니다. 자세한 내용은 개인정보처리방침을 확인해 주세요." },
  { q: "제 사진이 동의 없이 올라간 것 같아요.", a: "회원이 아니어도 문의 이메일로 삭제를 요청할 수 있습니다. 확인 후 지체 없이 삭제합니다." },
  { q: "크레딧은 어떻게 쓰이나요?", a: `프롬프트를 한 번 성공적으로 만들 때 1크레딧이 차감됩니다. 오류로 실패한 요청은 차감되지 않습니다. 생성 중 취소하면 하루 ${FREE_CANCELS}번까지는 차감되지 않고, 그 뒤로는 차감됩니다. 거절된 요청은 하루 ${FREE_BLOCKS}번까지 차감되지 않고, 그 뒤로 요청 내용 때문에 거절되면 크레딧이 차감됩니다(이미지 판정으로 거절된 경우는 항상 차감되지 않음). 지금은 유료 판매 없이 무료로만 운영합니다. 처음 가입하면 ${SIGNUP.amount}크레딧(${SIGNUP.expires_days}일 유효), 매일 ${DAILY.amount}크레딧을 드립니다. 매일 드리는 크레딧은 그날 한국 시간 자정에 사라지고 쌓이지 않습니다.` },
  { q: "로그인하지 않아도 쓸 수 있나요?", a: `네. 메인 화면에서 한 사람 하루 ${guestConfig.per_visitor_daily}번까지 만들어 볼 수 있습니다. 하루 전체 ${guestConfig.daily_total}회 선착순이고 한국 시간 자정에 다시 열립니다. 거절되거나 취소한 요청도 1회로 셉니다. 카메라·대사·길이 선택, 변환기, 편집기, 기록은 로그인해야 쓸 수 있습니다.` },
  { q: "만든 프롬프트는 어디에 쓰나요?", a: "MiniMax H3나 Wan 2.2로 영상을 만드는 도구에 붙여 넣습니다. H3는 MiniMax 공식 웹인 Hailuo AI, Wan 2.2는 fal.ai나 ComfyUI 등에서 쓸 수 있습니다. 여기에 올린 것과 같은 사진을 첫 장면으로 넣고 프롬프트를 붙여 넣으세요. 영상 생성 요금은 각 도구의 정책을 따릅니다." },
  { q: "어떤 모델용 프롬프트인가요?", a: "현재는 이미지로 영상을 만드는 MiniMax H3와 Wan 2.2를 지원합니다. 다른 모델과 모드는 차례로 추가할 예정입니다." },
  { q: "프롬프트 변환기는 무엇인가요?", a: `만든 프롬프트를 같은 종류의 다른 모델 형식으로 바꿔 줍니다(지금은 MiniMax H3 · Wan 2.2). 생성 결과의 ‘다른 모델로 변환’을 누르거나 변환기 메뉴에서 기록을 고르면 됩니다. 가장 최근 생성은 한 번 무료로 변환되고, 그 뒤에는 변환할 때마다 ${CONVERT}크레딧입니다. 다른 곳에서 만든 프롬프트를 붙여 넣어 바꿀 수도 있으며 이때는 항상 ${CONVERT}크레딧입니다. 대상 모델이 쓰지 않는 항목(예: Wan의 소리·대사)은 빼고 알려 드리고, 원본에 없는 내용은 지어내지 않고 비워 둡니다. 변환한 결과는 변환 내역에서 무료로 다시 볼 수 있습니다.` },
  { q: "프롬프트 편집기는 무엇인가요?", a: `이미 가지고 있는 MiniMax H3·Wan 2.2 프롬프트를 내 사진에 맞게 고치는 기능입니다. 사진과 안 맞는 옷·배경·조명·구도에 밑줄이 생기고, 고칠 부분만 골라 적용합니다. 카메라·동작·소리·대사는 한 줄로 수정을 요청할 수 있고, 프롬프트에 없는 내용은 어울리는 자리에 넣어 줍니다. 한 번에 ${FIT.cost}크레딧이고 수정 요청 ${FIT.edits_included}번이 들어 있으며, 더 필요하면 ${FIT.extra}크레딧으로 ${FIT.edits_extra}번을 추가합니다. AI가 사진과 프롬프트를 비교하므로 안 맞는 곳이 없어도 차감됩니다. 편집한 결과는 내역에서 무료로 다시 볼 수 있습니다.` },
  { q: "진행 속도(천천히·보통·빠름)는 무엇인가요?", a: "영상 안에서 동작을 얼마나 촘촘하게 배치할지 정합니다. ‘빠름’은 첫 동작을 영상 앞 20% 안에 끝내고 동작을 더 많이 넣습니다." },
  { q: "‘핵심 동작 비워두기’는 무엇인가요?", a: "결과 프롬프트의 핵심 동작 자리를 빈칸으로 남겨 두는 기능입니다. 나머지 장면·카메라·조명은 채워지고, 핵심 동작은 사용하는 도구에서 직접 적으면 됩니다." },
  { q: "요청이 거절되었어요.", a: "미성년자로 보이는 인물, 성적인 이미지나 요청, 특정 타인을 지목하는 요청은 처리하지 않습니다. 정상적인 요청이 잘못 거절되었다면 문의 페이지로 알려 주세요." },
  { q: "‘일부 표현이 조정되었습니다’는 무슨 뜻인가요?", a: "실사 인물 사진에서 일부 표현이 정책에 맞지 않을 때, 요청 전체를 거절하는 대신 그 부분만 중립적인 표현으로 바꿔 작성했다는 뜻입니다." },
  { q: "언어는 어떻게 바꾸나요?", a: "브라우저 언어가 한국어면 한국어, 그 외에는 영어로 보입니다. 페이지 맨 아래에서 직접 바꿀 수 있습니다." },
];

const EN = [
  { q: "Do you generate images or videos?", a: "No. E2P only writes prompt text. Copy the result into the tool you use, such as ComfyUI, to make the video." },
  { q: "Are my images stored?", a: "Yes, for a limited time only. To check quality, handle support requests and prevent abuse, we keep images encrypted and delete them automatically: all images after 72 hours, images declined under our policy after 30 days. Location and other metadata are removed first, and images are never used to train AI models. We also record the request text and outcome to run the Service and prevent abuse. See the Privacy Policy for details." },
  { q: "I think a photo of me was uploaded without my consent.", a: "You can ask us to delete it by email, even if you are not a user. We will delete it without delay after checking." },
  { q: "How do credits work?", a: `Each successful prompt uses 1 credit. Failed requests are free. Your first ${FREE_CANCELS} cancellations a day are free; after that, cancelling uses the credit. Declined requests are free up to ${FREE_BLOCKS} times a day; after that, requests declined because of their content use a credit (requests declined because of the image are always free). The service is currently free only, with no paid plans. New accounts get ${SIGNUP.amount} credits (valid for ${SIGNUP.expires_days} days), plus ${DAILY.amount} credits every day. Daily credits expire at midnight Korea time and do not add up.` },
  { q: "Can I use it without signing in?", a: `Yes. On the home page each person can make up to ${guestConfig.per_visitor_daily} prompts a day. There are ${guestConfig.daily_total} tries a day in total, first come, first served, reset at midnight Korea time. Declined and cancelled requests count as a try. Camera, dialogue and length settings, the converter, editor and history need sign-in.` },
  { q: "Where do I use the prompt?", a: "Paste it into a tool that makes videos with MiniMax H3 or Wan 2.2. For H3 you can use Hailuo AI, MiniMax's official web app; for Wan 2.2, tools such as fal.ai or ComfyUI. Add the same image you used here as the first frame, then paste the prompt. Video generation is priced by each tool." },
  { q: "Which model are the prompts for?", a: "Currently the MiniMax H3 and Wan 2.2 image-to-video models. More models and modes are coming." },
  { q: "What is the prompt converter?", a: `It turns a prompt into another model's format of the same kind (currently MiniMax H3 · Wan 2.2). Press ‘Convert to another model’ on a result, or pick a record in the Converter. Your most recent generation converts once for free; after that each conversion uses ${CONVERT} credit. You can also paste a prompt made elsewhere, which always uses ${CONVERT} credit. Fields the target model doesn't use (such as Wan's sound and dialogue) are dropped and listed, and anything missing in the source is left empty instead of being made up. Saved conversions can be reopened for free.` },
  { q: "What is the prompt editor?", a: `It adjusts a MiniMax H3 or Wan 2.2 prompt you already have to your photo. Clothes, background, lighting and framing that do not match the photo are underlined, and you apply only the fixes you want. You can also request edits to the camera, action, sound or dialogue in one line, and anything not in the prompt yet is added where it fits. Each run uses ${FIT.cost} credit and includes ${FIT.edits_included} edit requests; ${FIT.edits_extra} more cost ${FIT.extra} credit. The comparison uses AI, so the credit is used even if everything already matches. You can reopen past results for free.` },
  { q: "What does pacing (slow / normal / fast) do?", a: "It controls how densely actions are placed in the clip. ‘Fast’ finishes the first action within the first 20% and adds more actions." },
  { q: "What is ‘leave the key action blank’?", a: "It keeps a placeholder where the key action goes. Everything else is filled in, and you write the key action in your own tool." },
  { q: "My request was declined.", a: "We don’t process people who look underage, sexual images or requests, or requests that identify a specific other person. If a normal request was declined, let us know via Contact." },
  { q: "What does ‘Some wording was adjusted’ mean?", a: "For photos of real people, part of the request was rewritten neutrally instead of declining the whole request." },
  { q: "How do I change the language?", a: "If your browser language is Korean you see Korean, otherwise English. You can switch at the bottom of any page." },
];

export default async function FaqPage() {
  const ko = (await getLocale()) === "ko";
  return (
    <DocPage rails="both" title={ko ? "자주 묻는 질문" : "Frequently asked questions"}>
      <div className="border-t border-line">
        {(ko ? KO : EN).map((f) => (
          <details key={f.q} className="group border-b border-border py-4">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-medium text-text">
              {f.q}
              <span className="text-faint transition group-open:rotate-45">+</span>
            </summary>
            <p className="mt-2 text-sm">{f.a}</p>
          </details>
        ))}
      </div>
      <AdSlot placement="faq" media="narrow" />
    </DocPage>
  );
}
