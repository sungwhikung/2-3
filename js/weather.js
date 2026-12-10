/* 학교(논산) 날씨와 미세먼지 — Open-Meteo (무료, 키 없음)를 각자 브라우저에서 바로 부른다.
   학교 와이파이처럼 open-meteo.com 이 막힌 곳을 위해 GitHub Actions 가 한 시간마다 받아 둔
   data/weather.json 도 함께 읽어서, 둘 중 되는 쪽(더 최근 것)을 쓴다.
   마지막으로 받은 값은 이 기기에 저장해 두고 30분 동안 다시 쓰며, 인터넷이 안 될 때도 보여 준다. */
import { $, esc, load, save } from "./util.js";

const PLACE = { name: "논산대건고", latitude: 36.2, longitude: 127.09 };
const KEY = "class23Weather";
const FRESH = 30 * 60 * 1000;
const FORECAST = "https://api.open-meteo.com/v1/forecast?" + new URLSearchParams({
  latitude: PLACE.latitude, longitude: PLACE.longitude, timezone: "Asia/Seoul", forecast_days: 6,
  current: "temperature_2m,apparent_temperature,weather_code,is_day,relative_humidity_2m,wind_speed_10m",
  hourly: "temperature_2m,precipitation_probability,weather_code,is_day",
  daily: "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max"
});
const AIR = "https://air-quality-api.open-meteo.com/v1/air-quality?" + new URLSearchParams({
  latitude: PLACE.latitude, longitude: PLACE.longitude, timezone: "Asia/Seoul", forecast_days: 2,
  current: "pm10,pm2_5", hourly: "pm10,pm2_5"
});

// 세계기상기구(WMO) 날씨 코드 → [이름, 낮 그림, 밤 그림]
const CODES = [
  [[0], "맑음", "☀️", "🌙"], [[1], "대체로 맑음", "🌤️", "🌙"], [[2], "구름 조금", "⛅", "☁️"], [[3], "흐림", "☁️", "☁️"],
  [[45, 48], "안개", "🌫️", "🌫️"], [[51, 53, 55, 56, 57], "이슬비", "🌦️", "🌧️"], [[61, 63, 66, 80, 81], "비", "🌧️", "🌧️"],
  [[65, 67, 82], "강한 비", "🌧️", "🌧️"], [[71, 73, 77, 85], "눈", "🌨️", "🌨️"], [[75, 86], "많은 눈", "❄️", "❄️"],
  [[95, 96, 99], "뇌우", "⛈️", "⛈️"]
];
const describe = (code, night) => {
  const [, name, day, moon] = CODES.find(([codes]) => codes.includes(code)) || [[], "날씨 정보 없음", "🌡️", "🌡️"];
  return { name, icon: night ? moon : day };
};
const isRain = code => code >= 51 && code <= 67 || code >= 80 && code <= 82 || code >= 95;
const isSnow = code => code >= 71 && code <= 77 || code === 85 || code === 86;

// 환경부 미세먼지 예보 등급 (㎍/㎥)
const GRADES = ["좋음", "보통", "나쁨", "매우 나쁨"];
const gradeOf = (value, cuts) => value == null ? -1 : cuts.findIndex(cut => value <= cut) === -1 ? 3 : cuts.findIndex(cut => value <= cut);
const pm10Grade = value => gradeOf(value, [30, 80, 150]);
const pm25Grade = value => gradeOf(value, [15, 35, 75]);

function kstNow() {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" }).formatToParts(new Date()).map(part => [part.type, part.value]));
  return { date: `${parts.year}-${parts.month}-${parts.day}`, hour: `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:00` };
}
const round = value => Math.round(value);
const dayLabel = (date, today) => {
  const diff = Math.round((new Date(`${date}T12:00`) - new Date(`${today}T12:00`)) / 864e5);
  if (diff === 0) return "오늘";
  if (diff === 1) return "내일";
  return new Intl.DateTimeFormat("ko-KR", { weekday: "short" }).format(new Date(`${date}T12:00`));
};

let data = null;      // { at, forecast, air }
let dayNote = () => ""; // 그 날의 외박·귀사 같은 표시 (app.js가 넘겨준다)

// 오늘(저녁이면 내일) 챙길 것 한 마디
function advice() {
  const { forecast, air } = data;
  const now = kstNow();
  const hours = forecast.hourly.time.map((time, index) => ({ time, code: forecast.hourly.weather_code[index], rain: forecast.hourly.precipitation_probability[index] }));
  const evening = Number(now.hour.slice(11, 13)) >= 18;
  const target = evening ? forecast.daily.time[1] : now.date;
  const window = hours.filter(hour => hour.time.startsWith(target) && (evening || hour.time >= now.hour) && hour.time.slice(11, 13) >= "06" && hour.time.slice(11, 13) <= "22");
  const when = evening ? "내일" : "오늘";
  const wet = window.filter(hour => hour.rain >= 50);
  const tips = [];
  if (wet.length) {
    const snow = wet.some(hour => isSnow(hour.code));
    tips.push(`${when} ${Number(wet[0].time.slice(11, 13))}시쯤부터 ${snow ? "눈" : "비"} 소식, 우산 챙기세요`);
  }
  // 추위는 아직 안 온 아침 기준: 오전에는 오늘, 낮 12시부터는 내일 아침
  const morning = Number(now.hour.slice(11, 13)) < 12 ? now.date : forecast.daily.time[forecast.daily.time.indexOf(now.date) + 1];
  const index = forecast.daily.time.indexOf(morning);
  const low = index >= 0 ? forecast.daily.temperature_2m_min[index] : null;
  const which = morning === now.date ? "오늘" : "내일";
  if (low != null && low <= -5) tips.push(`${which} 아침 ${round(low)}°, 두껍게 입으세요`);
  else if (low != null && low <= 0) tips.push(`${which} 아침 영하 ${round(low)}°, 따뜻하게 입으세요`);
  const dust = Math.max(pm10Grade(air?.current?.pm10), pm25Grade(air?.current?.pm2_5));
  if (dust >= 2) tips.push(`미세먼지 ${GRADES[dust]}, 마스크 챙기세요`);
  return tips;
}

function render() {
  const card = $("homeWeather");
  const line = $("homeWeatherLine");
  if (!data?.forecast) {
    line.hidden = true;
    card.innerHTML = '<div class="card-head"><h2>날씨</h2></div><p class="placeholder">날씨를 불러오지 못했어요. 와이파이나 데이터를 확인해 주세요.</p><button type="button" class="button w-retry">다시 불러오기</button>';
    card.querySelector(".w-retry").addEventListener("click", event => { event.target.disabled = true; event.target.textContent = "불러오는 중…"; refresh(true); });
    return;
  }
  const { forecast, air } = data;
  const now = kstNow();
  const current = forecast.current;
  const sky = describe(current.weather_code, !current.is_day);
  const todayIndex = Math.max(0, forecast.daily.time.indexOf(now.date));
  const high = round(forecast.daily.temperature_2m_max[todayIndex]);
  const low = round(forecast.daily.temperature_2m_min[todayIndex]);
  const tips = advice();

  // 칠판 한 줄
  line.hidden = false;
  line.innerHTML = `<span aria-hidden="true">${sky.icon}</span> ${round(current.temperature_2m)}° ${esc(sky.name)} · 최고 ${high}° 최저 ${low}°${tips.length ? ` · <strong>${esc(tips[0])}</strong>` : ""}`;

  // 시간별 (지금부터 12시간)
  const start = Math.max(0, forecast.hourly.time.findIndex(time => time >= now.hour));
  const hourly = forecast.hourly.time.slice(start, start + 13).map((time, offset) => {
    const index = start + offset;
    const look = describe(forecast.hourly.weather_code[index], !forecast.hourly.is_day[index]);
    const rain = forecast.hourly.precipitation_probability[index];
    const hour = Number(time.slice(11, 13));
    return `<li${offset === 0 ? ' class="now"' : ""}><span class="w-time">${offset === 0 ? "지금" : `${hour}시`}</span><span class="w-icon" role="img" aria-label="${esc(look.name)}">${look.icon}</span><b>${round(forecast.hourly.temperature_2m[index])}°</b><span class="w-rain${rain >= 50 ? " wet" : ""}">${rain ? `${rain}%` : ""}</span></li>`;
  }).join("");

  // 날짜별 (오늘부터 5일). 외박·귀사 날은 표시
  const daily = forecast.daily.time.slice(todayIndex, todayIndex + 5).map((date, offset) => {
    const index = todayIndex + offset;
    const look = describe(forecast.daily.weather_code[index], false);
    const rain = forecast.daily.precipitation_probability_max[index];
    const note = dayNote(date);
    return `<li><span class="w-day">${dayLabel(date, now.date)}${note ? `<em>${esc(note)}</em>` : ""}</span><span class="w-icon" role="img" aria-label="${esc(look.name)}">${look.icon}</span><span class="w-range"><span class="lo">${round(forecast.daily.temperature_2m_min[index])}°</span> / <b>${round(forecast.daily.temperature_2m_max[index])}°</b></span><span class="w-rain${rain >= 50 ? " wet" : ""}">${rain != null ? `${rain}%` : ""}</span></li>`;
  }).join("");

  const dust = [["미세먼지", air?.current?.pm10, pm10Grade], ["초미세먼지", air?.current?.pm2_5, pm25Grade]]
    .map(([name, value, grade]) => {
      const level = grade(value);
      return level < 0 ? "" : `<div class="dust g${level}"><span>${name}</span><b>${GRADES[level]}</b><small>${round(value)}㎍/㎥</small></div>`;
    }).join("");

  const at = new Date(data.at).toLocaleTimeString("ko-KR", { timeZone: "Asia/Seoul", hour: "numeric", minute: "2-digit" });
  card.innerHTML = `
    <div class="card-head"><h2>날씨 <span class="tag">${esc(PLACE.name)}</span></h2><span class="muted w-at">${at} 기준</span></div>
    <div class="w-now">
      <span class="w-big" aria-hidden="true">${sky.icon}</span>
      <div><p class="w-temp">${round(current.temperature_2m)}°<span>${esc(sky.name)}</span></p>
      <p class="muted">체감 ${round(current.apparent_temperature)}° · 습도 ${round(current.relative_humidity_2m)}% · 바람 ${(current.wind_speed_10m / 3.6).toFixed(1)}m/s</p></div>
      ${dust ? `<div class="w-dust">${dust}</div>` : ""}
    </div>
    ${tips.length ? `<ul class="w-tips">${tips.map(tip => `<li>${esc(tip)}</li>`).join("")}</ul>` : ""}
    <ol class="w-hourly" aria-label="시간별 예보">${hourly}</ol>
    <ol class="w-daily" aria-label="날짜별 예보">${daily}</ol>
    <p class="source-note">Open-Meteo 예보 모델 값이라 기상청 발표와 조금 다를 수 있어요.</p>`;
}

// 학교 와이파이 등에서 연결이 매달려 있으면 '불러오는 중'에 멈추므로 시간 제한을 둔다
// 날씨 서버가 가끔 한 번씩 응답 없이 매달리므로, 짧게 기다리고 자동으로 다시 요청한다
async function getJSON(url, ms, tries = 3) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await getOnce(url, ms);
    } catch (error) {
      if (attempt >= tries) throw error;
      await new Promise(resolve => setTimeout(resolve, 500));
    }
  }
}

async function getOnce(url, ms) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    const response = await fetch(url, { signal: controller.signal, cache: "no-store" });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return await response.json();
  } finally {
    clearTimeout(timer);
  }
}

let busy = null;
function refresh(force) {
  if (!force && data && Date.now() - data.at < FRESH) return safeRender();
  busy ||= (async () => {
    // 날씨가 오면 바로 보여 주고, 미세먼지는 따로 도착하는 대로 채운다
    const valid = forecast => forecast?.current && forecast?.hourly && forecast?.daily;
    // 학교 와이파이용: 사이트에 올려 둔 한 시간 단위 날씨 (같은 주소라 막히지 않는다)
    const backup = getJSON(`./data/weather.json?t=${Date.now()}`, 8000, 2).then(file => {
      if (!valid(file?.forecast) || (data && data.at >= file.at)) return;
      data = { at: file.at, forecast: file.forecast, air: file.air?.current ? file.air : data?.air ?? null };
      save(KEY, data);
      safeRender();
    }).catch(() => {});
    const airLater = getJSON(AIR, 6000, 2).catch(() => null); // 미세먼지가 안 돼도 날씨는 보여 준다
    try {
      const forecast = await getJSON(FORECAST, 6000, 4);
      if (!valid(forecast)) throw new Error("날씨 응답 형식이 달라요");
      data = { at: Date.now(), forecast, air: data?.air ?? null };
      save(KEY, data);
      safeRender();
    } catch (error) {
      console.warn("[2-3] 날씨 서버에 바로 연결하지 못했습니다. 사이트에 받아 둔 날씨를 씁니다.", error);
    }
    await backup;
    const air = await airLater;
    if (air?.current && data) {
      data.air = air;
      save(KEY, data);
    }
    safeRender();
  })().finally(() => { busy = null; });
  return busy;
}

function safeRender() {
  try {
    render();
  } catch (error) {
    console.error("[2-3] 날씨 표시 오류", error);
    data = null; // 망가진 저장값은 버린다
    save(KEY, null);
    render();
  }
}

export function setupWeather(options = {}) {
  if (options.dayNote) dayNote = options.dayNote;
  const saved = load(KEY, null);
  if (saved?.forecast) data = saved;
  if (data) safeRender(); // 받아 둔 값부터 바로 보여 주고 새로 받는다
  refresh(false);
  setInterval(() => { if (!document.hidden) refresh(false); }, 10 * 60 * 1000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) refresh(false); });
}
// 일정이 늦게 도착하면 외박 표시를 다시 그린다
export function rerenderWeather() { if (data) safeRender(); }
