"use strict";

const $ = (selector) => document.querySelector(selector);
const searchForm = $("#search");
const searchInput = $("#city-search");
const suggestions = $("#suggestions");
const statusMessage = $("#status-message");
const recentList = $("#recent-list");
const menuToggle = $("#menu-toggle");
const sidebar = $("#sidebar");
const dashboardWrap = $(".dashboard-wrap");
const WEATHER_CODES = {
  0: ["Clear sky", "☀"], 1: ["Mainly clear", "🌤"], 2: ["Partly cloudy", "⛅"], 3: ["Overcast", "☁"],
  45: ["Foggy", "🌫"], 48: ["Rime fog", "🌫"], 51: ["Light drizzle", "🌦"], 53: ["Drizzle", "🌦"], 55: ["Heavy drizzle", "🌧"],
  56: ["Freezing drizzle", "🌧"], 57: ["Freezing drizzle", "🌧"], 61: ["Light rain", "🌦"], 63: ["Rain", "🌧"], 65: ["Heavy rain", "🌧"],
  66: ["Freezing rain", "🌧"], 67: ["Heavy freezing rain", "🌧"], 71: ["Light snow", "🌨"], 73: ["Snow", "🌨"], 75: ["Heavy snow", "❄"],
  77: ["Snow grains", "🌨"], 80: ["Rain showers", "🌦"], 81: ["Rain showers", "🌧"], 82: ["Heavy showers", "🌧"], 85: ["Snow showers", "🌨"],
  86: ["Heavy snow showers", "🌨"], 95: ["Thunderstorm", "⛈"], 96: ["Thunderstorm with hail", "⛈"], 99: ["Thunderstorm with hail", "⛈"]
};
// Correct the rare thunderstorm code family lookup if a provider adds a code.
function weatherFor(code) { return WEATHER_CODES[code] || (code >= 95 ? ["Thunderstorm", "⛈"] : ["Conditions", "◌"]); }
const directionNames = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];

function safeRead(key, fallback) {
  try { const value = localStorage.getItem(key); return value ? JSON.parse(value) : fallback; }
  catch { return fallback; }
}
function safeWrite(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* Storage can be disabled. */ }
}
function setStatus(message, kind = "info") {
  statusMessage.textContent = message;
  statusMessage.dataset.kind = kind;
}
function setView(view) {
  const pages = {
    overview: ["hero-card", "conditions-grid", "trend-panel", "humidity-card", "wind-card", "pressure-card", "hourly-panel", "week-panel", "recent-panel", "wind-map-panel"],
    locations: ["recent-panel"],
    weather: ["hero-card", "conditions-grid", "humidity-card", "wind-card", "pressure-card"],
    analytics: ["conditions-grid", "trend-panel", "wind-map-panel"],
    forecast: ["hourly-panel", "week-panel"]
  };
  const titles = { overview: "Overview", locations: "Locations", weather: "Current conditions", analytics: "Weather analytics", forecast: "Forecast" };
  const visible = new Set(pages[view] || pages.overview);
  dashboardWrap.dataset.view = view;
  ["hero-card", "conditions-grid", "trend-panel", "humidity-card", "wind-card", "pressure-card", "section-heading", "hourly-panel", "week-panel", "recent-panel", "wind-map-panel"].forEach((className) => {
    const element = document.querySelector(`.${className}`);
    if (element) element.classList.toggle("view-hidden", !visible.has(className));
  });
  $("#view-title").textContent = titles[view] || titles.overview;
  document.querySelectorAll(".nav-item[data-view]").forEach((link) => {
    const active = link.dataset.view === view;
    link.classList.toggle("is-active", active);
    if (active) link.setAttribute("aria-current", "page"); else link.removeAttribute("aria-current");
  });
}
function formatTemp(value) { return Number.isFinite(value) ? `${Math.round(value)}°` : "--°"; }
function formatHour(value) {
  const hour = Number(String(value).split("T")[1]?.slice(0, 2));
  if (!Number.isFinite(hour)) return "--";
  return `${hour % 12 || 12}${hour < 12 ? "am" : "pm"}`;
}
function formatDay(value, index) {
  if (index === 0) return "Today";
  return new Intl.DateTimeFormat(undefined, { weekday: "short" }).format(new Date(`${value}T12:00:00`));
}
function formatToday() {
  const now = new Date();
  return new Intl.DateTimeFormat(undefined, { weekday: "long", month: "long", day: "numeric" }).format(now).toUpperCase();
}
function directionLabel(degrees) { return directionNames[Math.round((((degrees % 360) + 360) % 360) / 22.5) % 16]; }
function cityLabel(place) { return [place.name, place.admin1 && place.admin1 !== place.name ? place.admin1 : "", place.country].filter(Boolean).join(", "); }

async function fetchJson(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Weather service returned ${response.status}. Please try again.`);
  return response.json();
}
async function geocodeCity(query, count = 5) {
  const params = new URLSearchParams({ name: query, count: String(count), language: "en", format: "json" });
  const data = await fetchJson(`https://geocoding-api.open-meteo.com/v1/search?${params}`);
  return data.results || [];
}
async function loadWeather(place, options = {}) {
  const city = { name: place.name, admin1: place.admin1 || "", country: place.country || "", country_code: place.country_code || "", latitude: place.latitude, longitude: place.longitude };
  if (!Number.isFinite(city.latitude) || !Number.isFinite(city.longitude)) return setStatus("That place could not be located. Try a city and country name.", "error");
  setStatus(`Loading live weather for ${city.name}…`);
  const params = new URLSearchParams({ latitude: String(city.latitude), longitude: String(city.longitude), current: "temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation,weather_code,surface_pressure,wind_speed_10m,wind_direction_10m,wind_gusts_10m", hourly: "temperature_2m,precipitation_probability,weather_code", daily: "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max", forecast_days: "5", timezone: "auto", wind_speed_unit: "kmh" });
  try {
    const data = await fetchJson(`https://api.open-meteo.com/v1/forecast?${params}`);
    if (!data.current || !data.hourly || !data.daily) throw new Error("The weather service returned incomplete forecast data.");
    renderWeather(city, data);
    saveRecent(city, data);
    safeWrite("atmos-last-city", city);
    if (options.clearInput) searchInput.value = "";
    setStatus(`Live forecast loaded for ${city.name}.`, "success");
    window.setTimeout(() => { if (statusMessage.dataset.kind === "success") statusMessage.textContent = ""; }, 4200);
  } catch (error) {
    setStatus(error.message || "Could not load weather. Check your connection and try again.", "error");
  }
}

function renderWeather(city, data) {
  const current = data.current;
  const daily = data.daily;
  const [condition, icon] = weatherFor(current.weather_code);
  const image = current.weather_code >= 71 && current.weather_code < 90
    ? "https://images.unsplash.com/photo-1517299321609-52687d1bc55a?auto=format&fit=crop&w=1800&q=85"
    : current.weather_code >= 45 && current.weather_code < 70 || current.weather_code >= 95
      ? "https://images.unsplash.com/photo-1534088568595-a066f410bcda?auto=format&fit=crop&w=1800&q=85"
      : "https://images.unsplash.com/photo-1499346030926-9a72daac6c63?auto=format&fit=crop&w=1800&q=85";
  $(".hero-card").style.backgroundImage = `url("${image}")`;
  const upcoming = data.hourly.time.map((time, index) => ({ time, temperature: data.hourly.temperature_2m[index], rain: data.hourly.precipitation_probability[index], code: data.hourly.weather_code[index] })).filter((hour) => hour.time >= current.time).slice(0, 12);
  $("#hero-location").textContent = [city.name, city.admin1].filter(Boolean).join(", ");
  $("#hero-country").textContent = city.country;
  $("#top-location").textContent = cityLabel(city);
  $("#top-date").textContent = new Intl.DateTimeFormat(undefined, { weekday: "long", month: "long", day: "numeric" }).format(new Date(`${data.daily.time[0]}T12:00:00`));
  $("#current-condition").textContent = condition;
  $("#current-temp").textContent = Math.round(current.temperature_2m);
  $("#current-icon").textContent = icon;
  $("#feels-like").textContent = formatTemp(current.apparent_temperature);
  $("#current-description").textContent = `${condition}${current.is_day === 0 ? " · Night" : " · Daytime"}`;
  $("#high-temp").textContent = formatTemp(daily.temperature_2m_max[0]);
  $("#low-temp").textContent = formatTemp(daily.temperature_2m_min[0]);
  $("#precipitation").textContent = `${Math.round(daily.precipitation_probability_max[0] ?? 0)}%`;
  $("#local-time").textContent = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit", timeZone: data.timezone }).format(new Date());
  $("#humidity").innerHTML = `${Math.round(current.relative_humidity_2m)}<small>%</small>`;
  $("#humidity-meter").style.width = `${Math.max(0, Math.min(100, current.relative_humidity_2m))}%`;
  $("#humidity-note").textContent = current.relative_humidity_2m > 65 ? "A little humid" : current.relative_humidity_2m < 35 ? "On the dry side" : "Relative humidity";
  $("#wind-speed").innerHTML = `${Math.round(current.wind_speed_10m)}<small> km/h</small>`;
  const direction = directionLabel(current.wind_direction_10m);
  $("#wind-direction").textContent = `${direction} (${Math.round(current.wind_direction_10m)}°)`;
  $("#wind-gusts").textContent = `${Math.round(current.wind_gusts_10m)} km/h`;
  $("#wind-arrow").style.transform = `rotate(${current.wind_direction_10m - 45}deg)`;
  $("#pressure").innerHTML = `${Math.round(current.surface_pressure)}<small> hPa</small>`;
  const pressurePosition = Math.max(3, Math.min(97, ((current.surface_pressure - 970) / 70) * 100));
  $("#pressure-indicator").style.left = `${pressurePosition}%`;
  $("#pressure-note").textContent = current.surface_pressure < 1000 ? "Lower than average" : current.surface_pressure > 1025 ? "Higher than average" : "Atmospheric pressure";
  $("#map-wind-speed").textContent = Math.round(current.wind_speed_10m);
  $("#compass-needle").style.transform = `rotate(${current.wind_direction_10m}deg)`;
  $("#map-wind-caption").textContent = `${direction} wind · ${Math.round(current.wind_speed_10m)} km/h`;
  renderChart(upcoming);
  renderHourly(upcoming);
  renderWeek(data.daily);
}

function renderChart(hours) {
  const values = hours.slice(0, 8).map((hour) => hour.temperature).filter(Number.isFinite);
  if (!values.length) return;
  const min = Math.min(...values) - 1;
  const max = Math.max(...values) + 1;
  const range = max - min || 1;
  const points = values.map((value, index) => `${Math.round(index * 600 / Math.max(1, values.length - 1))},${Math.round(120 - ((value - min) / range) * 95)}`);
  const line = points.map((point, index) => `${index ? "L" : "M"} ${point}`).join(" ");
  $("#temperature-chart .chart-line").setAttribute("d", line);
  $("#temperature-chart .chart-area").setAttribute("d", `${line} L 600 145 L 0 145 Z`);
  $("#trend-range").innerHTML = `${formatTemp(values[0])} <i>→</i> ${formatTemp(values[values.length - 1])}`;
  $("#chart-labels").replaceChildren(...hours.slice(0, 6).filter((_, index) => index % 1 === 0).map((hour) => {
    const label = document.createElement("span"); label.textContent = formatHour(hour.time); return label;
  }));
}
function renderHourly(hours) {
  const list = $("#hourly-list");
  list.replaceChildren(...hours.slice(0, 8).map((hour) => {
    const card = document.createElement("div"); card.className = "hour-card";
    const time = document.createElement("span"); time.className = "hour-time"; time.textContent = formatHour(hour.time);
    const weatherIcon = document.createElement("span"); weatherIcon.className = "hour-icon"; weatherIcon.setAttribute("aria-hidden", "true"); weatherIcon.textContent = weatherFor(hour.code)[1];
    const temp = document.createElement("span"); temp.className = "hour-temp"; temp.textContent = formatTemp(hour.temperature);
    const rain = document.createElement("span"); rain.className = "hour-rain"; rain.textContent = `${Math.round(hour.rain ?? 0)}% rain`;
    card.append(time, weatherIcon, temp, rain); return card;
  }));
}
function renderWeek(daily) {
  const list = $("#week-list");
  list.replaceChildren(...daily.time.slice(0, 5).map((day, index) => {
    const card = document.createElement("div"); card.className = "day-card";
    const name = document.createElement("span"); name.className = "day-name"; name.textContent = formatDay(day, index);
    const weatherIcon = document.createElement("span"); weatherIcon.className = "day-icon"; weatherIcon.setAttribute("aria-hidden", "true"); weatherIcon.textContent = weatherFor(daily.weather_code[index])[1];
    const temps = document.createElement("span"); temps.className = "day-temps";
    const high = document.createElement("b"); high.textContent = formatTemp(daily.temperature_2m_max[index]);
    const low = document.createElement("span"); low.textContent = formatTemp(daily.temperature_2m_min[index]);
    const rain = document.createElement("span"); rain.className = "day-rain"; rain.textContent = `${Math.round(daily.precipitation_probability_max[index] ?? 0)}% rain`;
    temps.append(high, low); card.append(name, weatherIcon, temps, rain); return card;
  }));
}

function saveRecent(city, data) {
  const current = data.current;
  const record = { ...city, temperature: Math.round(current.temperature_2m), code: current.weather_code };
  const recent = [record, ...safeRead("atmos-recent-cities", []).filter((item) => !(item.name === city.name && item.country === city.country))].slice(0, 3);
  safeWrite("atmos-recent-cities", recent);
  renderRecent(recent);
}
function renderRecent(items) {
  if (!items.length) { recentList.innerHTML = '<p class="empty-note">Your searched places will appear here.</p>'; return; }
  recentList.replaceChildren(...items.map((item) => {
    const button = document.createElement("button"); button.className = "recent-item"; button.type = "button";
    const weatherIcon = document.createElement("span"); weatherIcon.className = "recent-weather-icon"; weatherIcon.textContent = weatherFor(item.code)[1];
    const info = document.createElement("span"); info.className = "recent-info";
    const name = document.createElement("strong"); name.textContent = item.name;
    const country = document.createElement("span"); country.textContent = [item.admin1, item.country].filter(Boolean).join(", ");
    const temperature = document.createElement("span"); temperature.className = "recent-temp"; temperature.textContent = formatTemp(item.temperature);
    info.append(name, country); button.append(weatherIcon, info, temperature);
    button.addEventListener("click", () => loadWeather(item)); return button;
  }));
}

let suggestionTimer;
let suggestionRequest = 0;
searchInput.addEventListener("input", () => {
  window.clearTimeout(suggestionTimer);
  const query = searchInput.value.trim();
  if (query.length < 2) { suggestions.hidden = true; suggestions.replaceChildren(); return; }
  suggestionTimer = window.setTimeout(async () => {
    const requestId = ++suggestionRequest;
    try {
      const places = await geocodeCity(query);
      if (requestId !== suggestionRequest) return;
      suggestions.replaceChildren(...places.map((place) => {
        const button = document.createElement("button"); button.className = "suggestion"; button.type = "button"; button.setAttribute("role", "option");
        const name = document.createElement("span"); name.textContent = place.name;
        const details = document.createElement("small"); details.textContent = [place.admin1, place.country].filter(Boolean).join(", ");
        button.append(name, details); button.addEventListener("click", () => { suggestions.hidden = true; setView("weather"); loadWeather(place, { clearInput: true }); }); return button;
      }));
      suggestions.hidden = places.length === 0;
    } catch { suggestions.hidden = true; }
  }, 350);
});
searchForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const query = searchInput.value.trim();
  if (query.length < 2) { setStatus("Enter at least two letters to search for a place.", "error"); searchInput.focus(); return; }
  suggestions.hidden = true;
  setStatus(`Searching for ${query}…`);
  try {
    const places = await geocodeCity(query, 1);
    if (!places.length) { setStatus(`No city found for “${query}”. Try another spelling.`, "error"); return; }
    setView("weather");
    await loadWeather(places[0], { clearInput: true });
  } catch (error) { setStatus(error.message || "Search failed. Check your connection and try again.", "error"); }
});
document.addEventListener("click", (event) => { if (!searchForm.contains(event.target)) suggestions.hidden = true; });
menuToggle.addEventListener("click", () => {
  const open = sidebar.classList.toggle("is-open"); menuToggle.setAttribute("aria-expanded", String(open));
});
document.querySelectorAll(".nav-item[data-view]").forEach((link) => link.addEventListener("click", (event) => {
  event.preventDefault();
  setView(link.dataset.view);
  if (link.dataset.view === "locations") searchInput.focus();
  if (window.innerWidth <= 760) { sidebar.classList.remove("is-open"); menuToggle.setAttribute("aria-expanded", "false"); }
}));
const recentOnLoad = safeRead("atmos-recent-cities", []);
renderRecent(recentOnLoad);
setView("overview");
$("#today-date").textContent = formatToday();
const initialCity = safeRead("atmos-last-city", { name: "London", country: "United Kingdom", country_code: "GB", latitude: 51.5072, longitude: -0.1276 });
loadWeather(initialCity);
