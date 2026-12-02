/* 앱으로 설치
   - 크롬·엣지·삼성 인터넷(크롬북 포함): 설치 창을 바로 띄운다
   - 아이폰·아이패드: 설치 창이 없어서 '홈 화면에 추가' 방법을 알려 준다
   - 카카오톡 같은 앱 안의 브라우저: 설치가 안 되므로 다른 브라우저로 여는 방법을 알려 준다
   이미 앱으로 열었으면 아무것도 띄우지 않는다. */
import { $, esc, load, save, toast } from "./util.js";

const LATER_KEY = "class23InstallLater";
const LATER_DAYS = 14; // "나중에"를 누르면 이 기간 동안 홈에 안내를 다시 띄우지 않는다
const IN_APP = [
  [/KAKAOTALK/i, "카카오톡"], [/Instagram/i, "인스타그램"], [/FBAN|FBAV|FB_IAB/i, "페이스북"],
  [/NAVER\(inapp/i, "네이버 앱"], [/\bLine\//i, "라인"], [/DaumApps/i, "다음 앱"], [/everytimeApp/i, "에브리타임"], [/BAND\//i, "밴드"]
];

const ua = navigator.userAgent;
const isIOS = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const isAndroid = /Android/i.test(ua);
const isKakao = /KAKAOTALK/i.test(ua);
const inApp = IN_APP.find(([pattern]) => pattern.test(ua))?.[1] || "";
const installed = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
const siteURL = () => location.origin + location.pathname;

// index.html에서 미리 잡아 둔 설치 이벤트 (이 파일이 준비되기 전에 올 수 있어서)
let deferred = window.__installPrompt || null;

// 지금 할 수 있는 설치 방법: "prompt" | "ios" | "inapp" | ""
function method() {
  if (installed()) return "";
  if (inApp) return "inapp";
  if (deferred) return "prompt";
  if (isIOS) return "ios";
  return "";
}

const SHARE_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12M8 7l4-4 4 4M6 11H5v10h14V11h-1"/></svg>';
const later = '<button class="text-button" type="button" data-install="later">나중에</button>';

function cardHTML(kind) {
  if (kind === "prompt") {
    return { title: "앱으로 설치하기", body: "홈 화면이나 앱 목록에서 바로 열 수 있어요. 인터넷이 잠깐 끊겨도 마지막으로 본 급식과 시간표가 보여요.", actions: `<button class="button primary" type="button" data-install="prompt">설치하기</button>${later}` };
  }
  if (kind === "ios") {
    return { title: "홈 화면에 추가하기", body: `공유 버튼 ${SHARE_ICON}을 누르고 <strong>홈 화면에 추가</strong>를 고르면 앱처럼 열 수 있어요. 공유 버튼이 안 보이면 <strong>⋯</strong> 버튼 안에 있어요.`, actions: '<button class="button" type="button" data-install="later">알겠어요</button>' };
  }
  // 앱 안의 브라우저: 카카오톡은 바로 바깥 브라우저로, 안드로이드는 크롬으로, 아이폰은 주소 복사
  const open = isKakao ? '<button class="button primary" type="button" data-install="external">다른 브라우저로 열기</button>'
    : isAndroid ? '<button class="button primary" type="button" data-install="external">크롬으로 열기</button>'
    : '<button class="button primary" type="button" data-install="copy">주소 복사하기</button>';
  const how = isKakao || isAndroid ? "크롬이나 Safari로 열면 앱으로 설치할 수 있어요."
    : "오른쪽 위 메뉴에서 <strong>Safari로 열기</strong>를 누르거나, 주소를 복사해 Safari에 붙여 넣으면 앱으로 설치할 수 있어요.";
  return { title: `${esc(inApp)}에서는 설치할 수 없어요`, body: how, actions: open + later };
}

function render(force) {
  const kind = method();
  const button = $("installButton");
  button.hidden = !kind;
  button.textContent = kind === "prompt" ? "앱으로 설치하기" : "앱으로 설치하는 방법";

  const card = $("installCard");
  const waiting = Date.now() - load(LATER_KEY, 0) < LATER_DAYS * 864e5;
  card.hidden = !kind || (waiting && !force);
  if (card.hidden) return;
  const { title, body, actions } = cardHTML(kind);
  card.innerHTML = `<img class="install-icon" src="./icons/icon-192.png" alt="" width="48" height="48"><div class="install-text"><h2 id="installTitle">${title}</h2><p>${body}</p></div><div class="install-actions">${actions}</div>`;
}

async function promptInstall() {
  const event = deferred;
  if (!event) return;
  deferred = null; // 설치 창은 이벤트 하나당 한 번만 띄울 수 있다
  window.__installPrompt = null;
  event.prompt();
  const { outcome } = await event.userChoice;
  render();
  if (outcome !== "accepted") toast("설치하지 않았어요. 다음에 사이트를 열면 다시 설치할 수 있어요.");
}

// 앱 안의 브라우저에서 바깥 브라우저로 여는 주소 (카카오톡은 기본 브라우저, 다른 안드로이드 앱은 크롬)
export function outsideURL() {
  if (isKakao) return `kakaotalk://web/openExternal?url=${encodeURIComponent(siteURL())}`;
  if (isAndroid) return `intent://${siteURL().replace(/^https?:\/\//, "")}#Intent;scheme=https;package=com.android.chrome;end`;
  return "";
}

function openOutside() {
  const url = outsideURL();
  if (url) location.href = url;
}

async function copyAddress() {
  try {
    await navigator.clipboard.writeText(siteURL());
    toast("주소를 복사했어요. Safari 주소창에 붙여 넣으세요.");
  } catch {
    toast(`주소를 복사하지 못했어요. ${siteURL()} 를 직접 입력해 주세요.`);
  }
}

export function setupInstall() {
  // 인터넷이 끊겨도 마지막으로 본 화면을 보여 주는 서비스 워커 (설치한 앱에서도 쓴다)
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("./sw.js").catch(error => console.warn("[2-3] 서비스 워커 등록 실패:", error));

  window.addEventListener("beforeinstallprompt", event => {
    event.preventDefault(); // 브라우저가 따로 띄우는 작은 배너 대신 우리 안내를 쓴다
    deferred = event;
    render();
  });
  window.addEventListener("appinstalled", () => {
    deferred = null;
    window.__installPrompt = null;
    render();
    toast("앱으로 설치했어요. 홈 화면이나 앱 목록에서 열 수 있어요.");
  });
  matchMedia("(display-mode: standalone)").addEventListener?.("change", () => render());

  $("installCard").addEventListener("click", event => {
    const action = event.target.closest("[data-install]")?.dataset.install;
    if (action === "prompt") promptInstall();
    if (action === "external") openOutside();
    if (action === "copy") copyAddress();
    if (action === "later") {
      save(LATER_KEY, Date.now());
      render();
      toast(`맨 아래 ‘${$("installButton").textContent}’ 버튼으로 언제든 다시 볼 수 있어요.`);
    }
  });
  // 바닥글 버튼: 설치 창이 있으면 바로 띄우고, 없으면 홈의 설치 안내를 다시 보여 준다
  $("installButton").addEventListener("click", () => {
    if (method() === "prompt") return promptInstall();
    if (location.hash && location.hash !== "#home") location.hash = "#home";
    render(true);
    // 탭을 홈으로 바꾸면 화면이 맨 위로 가므로 그 다음에 안내로 내려간다
    setTimeout(() => $("installCard").scrollIntoView({ behavior: "smooth", block: "center" }), 80);
  });
  render();
}
