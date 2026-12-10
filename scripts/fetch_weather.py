"""학교(논산) 날씨와 미세먼지를 Open-Meteo 에서 받아 data/weather.json 으로 저장한다.

학교 와이파이처럼 open-meteo.com 이 막힌 곳에서도 사이트(github.io)에 있는 이 파일로 날씨를 볼 수 있게 한다.
요청 항목은 js/weather.js 의 FORECAST, AIR 와 같게 맞춘다.
"""
import json
import time
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import Request, urlopen

LATITUDE, LONGITUDE = 36.2, 127.09
OUTPUT = Path("data/weather.json")

FORECAST = "https://api.open-meteo.com/v1/forecast?" + urlencode({
    "latitude": LATITUDE, "longitude": LONGITUDE, "timezone": "Asia/Seoul", "forecast_days": 6,
    "current": "temperature_2m,apparent_temperature,weather_code,is_day,relative_humidity_2m,wind_speed_10m",
    "hourly": "temperature_2m,precipitation_probability,weather_code,is_day",
    "daily": "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max",
})
AIR = "https://air-quality-api.open-meteo.com/v1/air-quality?" + urlencode({
    "latitude": LATITUDE, "longitude": LONGITUDE, "timezone": "Asia/Seoul", "forecast_days": 2,
    "current": "pm10,pm2_5", "hourly": "pm10,pm2_5",
})


def get(url, tries=4):
    for attempt in range(1, tries + 1):
        try:
            with urlopen(Request(url, headers={"User-Agent": "class-site-weather"}), timeout=15) as response:
                return json.load(response)
        except Exception as error:  # 가끔 응답 없이 끊기므로 몇 번 다시 시도한다
            print(f"{url.split('?')[0]} 시도 {attempt} 실패: {error}")
            if attempt == tries:
                raise
            time.sleep(3 * attempt)


def main():
    forecast = get(FORECAST)
    if not all(key in forecast for key in ("current", "hourly", "daily")):
        raise SystemExit("날씨 응답 형식이 달라요")
    try:
        air = get(AIR, tries=3)
    except Exception:
        air = None  # 미세먼지가 안 돼도 날씨는 저장한다
    data = {"at": int(time.time() * 1000), "forecast": forecast, "air": air}
    OUTPUT.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"저장: {OUTPUT} ({OUTPUT.stat().st_size} bytes)")


if __name__ == "__main__":
    main()
