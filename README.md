# Project 04: Atmos Weather Dashboard

A responsive, full-screen weather dashboard built with HTML, CSS, and vanilla JavaScript. The interface uses Open-Meteo geocoding and forecast APIs for city search, current conditions, hourly and five-day forecasts, and wind data.

## Run locally

Open `index.html` in a modern browser. There is no build step or framework. The browser needs an internet connection to load weather data, the optional Google font, and the hero photography.

## Features

- Debounced city suggestions and validated city search.
- Live current conditions, 24-hour temperature trend, hourly outlook, and five-day forecast.
- Separate Overview, Locations, Conditions, Analytics, and Forecast views in the sidebar.
- Recent cities and last searched city stored in `localStorage`.
- Responsive collapsible navigation and stacked mobile layout.
- Loading and error messages, checked HTTP responses, and graceful local storage handling.

Weather data comes from [Open-Meteo](https://open-meteo.com/).
