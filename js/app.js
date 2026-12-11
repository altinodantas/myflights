(function () {
  const AIRPORTS = window.AIRPORTS;
  const SEAT = { 0: "Não informado", 1: "Janela", 2: "Meio", 3: "Corredor" };
  const CABIN = { 0: "Não informada", 1: "Econômica", 2: "Econômica+", 3: "Executiva", 4: "Primeira" };
  const REASON = { 0: "Não informado", 1: "Lazer", 2: "Negócios", 3: "Tripulação", 4: "Outro" };
  const AIRLINE_COLOR = {
    G3: "#ea580c",
    AD: "#0052ff",
    LA: "#4f46e5",
    JJ: "#7c3aed",
    AF: "#0f2a60",
    TP: "#059669",
    AV: "#dc2626",
    O6: "#be123c",
  };
  const AIRLINE_SHORT = {
    G3: "GOL",
    AD: "Azul",
    LA: "LATAM",
    JJ: "LATAM Brasil",
    AF: "Air France",
    TP: "TAP",
    AV: "Avianca",
    O6: "Avianca Brazil",
  };
  const MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
  const SORTS = new Set(["date-desc", "date-asc", "duration-desc", "distance-desc", "airline"]);
  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;

  const flights = (window.FLIGHTS || []).map((flight) => {
    const from = AIRPORTS[flight.from];
    const to = AIRPORTS[flight.to];
    const km = from && to ? haversine(from, to) : null;
    const hay = norm([
      flight.flight, flight.airline, flight.airlineCode, flight.aircraft, flight.aircraftCode,
      flight.family, flight.registration, flight.seat, flight.note, flight.date, flight.from, flight.to,
      from && from.city, from && from.name, from && from.country, from && from.icao,
      to && to.city, to && to.name, to && to.country, to && to.icao,
      SEAT[flight.seatType], CABIN[flight.cabin], REASON[flight.reason],
    ].filter(Boolean).join(" "));
    return { ...flight, km, hay };
  });
  const byId = new Map(flights.map((flight) => [flight.id, flight]));

  const state = {
    q: "",
    years: new Set(),
    airlines: new Set(),
    family: "",
    country: "",
    from: "",
    to: "",
    via: "",
    seat: "",
    cabin: "",
    reason: "",
    notes: false,
    sort: "date-desc",
    activeId: null,
    hoverId: null,
  };

  const yearCounts = new Map();
  const airlineCounts = new Map();
  for (const flight of flights) {
    const year = flight.date.slice(0, 4);
    yearCounts.set(year, (yearCounts.get(year) || 0) + 1);
    airlineCounts.set(flight.airlineCode, (airlineCounts.get(flight.airlineCode) || 0) + 1);
  }
  const years = [...yearCounts.keys()].sort();
  const airlineCodes = [...airlineCounts.entries()].sort((a, b) => b[1] - a[1]).map(([code]) => code);
  const usedIata = [...new Set(flights.flatMap((flight) => [flight.from, flight.to]))]
    .filter((code) => AIRPORTS[code])
    .sort((a, b) => AIRPORTS[a].city.localeCompare(AIRPORTS[b].city, "pt") || a.localeCompare(b));
  const countries = [...new Set(usedIata.map((code) => AIRPORTS[code].country))]
    .sort((a, b) => a.localeCompare(b, "pt"));
  const families = [...new Set(flights.map((flight) => flight.family))].sort((a, b) => {
    if (a === "Não informada") return 1;
    if (b === "Não informada") return -1;
    return a.localeCompare(b, "pt");
  });

  const els = {
    lede: document.getElementById("lede"),
    insight: document.getElementById("insight"),
    timeline: document.getElementById("timeline"),
    airlines: document.getElementById("airlines"),
    list: document.getElementById("list"),
    tokens: document.getElementById("active-filters"),
    legend: document.getElementById("legend"),
    mapEmpty: document.getElementById("map-empty"),
    q: document.getElementById("q"),
    family: document.getElementById("family"),
    country: document.getElementById("country"),
    from: document.getElementById("from"),
    to: document.getElementById("to"),
    via: document.getElementById("via"),
    seat: document.getElementById("seat"),
    cabin: document.getElementById("cabin"),
    reason: document.getElementById("reason"),
    notes: document.getElementById("notes"),
    sort: document.getElementById("sort"),
    clear: document.getElementById("clear"),
    source: document.getElementById("source-file"),
    flights: document.getElementById("s-flights"),
    hours: document.getElementById("s-hours"),
    km: document.getElementById("s-km"),
    airports: document.getElementById("s-airports"),
    countries: document.getElementById("s-countries"),
    airlinesStat: document.getElementById("s-airlines"),
    listTitle: document.getElementById("list-title"),
  };

  let map;
  let routeLayer;
  let airportLayer;
  let highlightLayer;
  const geometry = new Map();
  let visible = [];
  let searchTimer;

  function norm(value) {
    return String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  }

  function esc(value) {
    return String(value ?? "").replace(/[&<>"']/g, (char) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    }[char]));
  }

  function toRad(deg) { return deg * Math.PI / 180; }
  function toDeg(rad) { return rad * 180 / Math.PI; }

  function haversine(a, b) {
    const radius = 6371.0088;
    const dLat = toRad(b.lat - a.lat);
    const dLon = toRad(b.lon - a.lon);
    const lat1 = toRad(a.lat);
    const lat2 = toRad(b.lat);
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
    return 2 * radius * Math.asin(Math.min(1, Math.sqrt(h)));
  }

  function gcPoints(a, b, steps = 40) {
    const lat1 = toRad(a.lat);
    const lon1 = toRad(a.lon);
    const lat2 = toRad(b.lat);
    const lon2 = toRad(b.lon);
    const d = 2 * Math.asin(Math.sqrt(
      Math.sin((lat2 - lat1) / 2) ** 2 +
      Math.cos(lat1) * Math.cos(lat2) * Math.sin((lon2 - lon1) / 2) ** 2
    ));
    if (d < 1e-6) return [[a.lat, a.lon], [b.lat, b.lon]];
    const points = [];
    for (let i = 0; i <= steps; i += 1) {
      const f = i / steps;
      const A = Math.sin((1 - f) * d) / Math.sin(d);
      const B = Math.sin(f * d) / Math.sin(d);
      const x = A * Math.cos(lat1) * Math.cos(lon1) + B * Math.cos(lat2) * Math.cos(lon2);
      const y = A * Math.cos(lat1) * Math.sin(lon1) + B * Math.cos(lat2) * Math.sin(lon2);
      const z = A * Math.sin(lat1) + B * Math.sin(lat2);
      points.push([toDeg(Math.atan2(z, Math.sqrt(x * x + y * y))), toDeg(Math.atan2(y, x))]);
    }
    return points;
  }

  function bearing(p1, p2) {
    const lat1 = toRad(p1[0]);
    const lat2 = toRad(p2[0]);
    const dLon = toRad(p2[1] - p1[1]);
    const y = Math.sin(dLon) * Math.cos(lat2);
    const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);
    return (toDeg(Math.atan2(y, x)) + 360) % 360;
  }

  function destination(point, bearingDeg, distanceKm) {
    const radius = 6371.0088;
    const delta = distanceKm / radius;
    const theta = toRad(bearingDeg);
    const lat1 = toRad(point[0]);
    const lon1 = toRad(point[1]);
    const lat2 = Math.asin(Math.sin(lat1) * Math.cos(delta) + Math.cos(lat1) * Math.sin(delta) * Math.cos(theta));
    const lon2 = lon1 + Math.atan2(
      Math.sin(theta) * Math.sin(delta) * Math.cos(lat1),
      Math.cos(delta) - Math.sin(lat1) * Math.sin(lat2)
    );
    return [toDeg(lat2), ((toDeg(lon2) + 540) % 360) - 180];
  }

  function offsetRoute(a, b, bulge) {
    const base = gcPoints(a, b, 42);
    if (!bulge) return base;
    return base.map((point, index) => {
      const t = index / (base.length - 1);
      const shift = Math.sin(Math.PI * t) * bulge;
      if (Math.abs(shift) < 0.5) return point;
      const prev = base[Math.max(0, index - 1)];
      const next = base[Math.min(base.length - 1, index + 1)];
      return destination(point, bearing(prev, next) + 90, shift);
    });
  }

  function bulgeKm(distance, index) {
    const base = Math.max(16, Math.min(380, distance * 0.055));
    return base * (1 + index * 0.65);
  }

  function formatDate(iso) {
    const [year, month, day] = iso.split("-");
    return `${Number(day)} ${MONTHS[Number(month) - 1]} ${year}`;
  }

  function formatDuration(total) {
    const hours = Math.floor(total / 60);
    const mins = total % 60;
    if (hours && mins) return `${hours} h ${String(mins).padStart(2, "0")} min`;
    if (hours) return `${hours} h`;
    return `${mins} min`;
  }

  function formatHours(total) {
    const hours = Math.floor(total / 60);
    const mins = total % 60;
    return mins ? `${hours}h${String(mins).padStart(2, "0")}` : `${hours}h`;
  }

  function formatKm(km) {
    if (km == null) return "—";
    return `${Math.round(km).toLocaleString("pt-BR")} km`;
  }

  function shortAirline(code) {
    return AIRLINE_SHORT[code] || code;
  }

  function shortPlace(code) {
    const airport = AIRPORTS[code];
    if (!airport) return code;
    const duplicated = Object.values(AIRPORTS).some((other) => other !== airport && other.city === airport.city);
    return duplicated ? airport.name : airport.city;
  }

  function longPlace(code) {
    const airport = AIRPORTS[code];
    if (!airport) return code;
    const country = airport.country === "Brasil" ? "" : ` · ${airport.country}`;
    return `${airport.city}, ${airport.name}${country}`;
  }

  function place(code) {
    const airport = AIRPORTS[code];
    return airport ? `${airport.city} (${code})` : code;
  }

  function seatLine(flight) {
    const kind = SEAT[flight.seatType] || "Não informado";
    if (flight.seat && flight.seatType) return `${flight.seat} · ${kind}`;
    if (flight.seat) return flight.seat;
    if (flight.seatType) return kind;
    return "Não informado";
  }

  function timeHTML(flight) {
    if (!flight.dep && !flight.arr) return "—";
    const nextDay = flight.dep && flight.arr && flight.arr <= flight.dep;
    const mark = nextDay ? ' <sup title="Horário de chegada no dia seguinte">+1</sup>' : "";
    return `${esc(flight.dep)} – ${esc(flight.arr)}${mark}`;
  }

  function regHTML(registration) {
    if (!registration) return "—";
    const href = `https://www.flightradar24.com/data/aircraft/${encodeURIComponent(registration.toLowerCase())}`;
    return `<a href="${href}" target="_blank" rel="noopener noreferrer">${esc(registration)}</a>`;
  }

  function topCount(items) {
    const counts = new Map();
    for (const item of items) counts.set(item, (counts.get(item) || 0) + 1);
    return [...counts.entries()].sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0]), "pt"))[0];
  }

  function passes(flight) {
    if (state.years.size && !state.years.has(flight.date.slice(0, 4))) return false;
    if (state.airlines.size && !state.airlines.has(flight.airlineCode)) return false;
    if (state.family && flight.family !== state.family) return false;
    if (state.from && flight.from !== state.from) return false;
    if (state.to && flight.to !== state.to) return false;
    if (state.via && flight.from !== state.via && flight.to !== state.via) return false;
    if (state.seat !== "" && String(flight.seatType) !== state.seat) return false;
    if (state.cabin !== "" && String(flight.cabin) !== state.cabin) return false;
    if (state.reason !== "" && String(flight.reason) !== state.reason) return false;
    if (state.notes && !flight.note) return false;
    if (state.country) {
      const from = AIRPORTS[flight.from];
      const to = AIRPORTS[flight.to];
      if ((!from || from.country !== state.country) && (!to || to.country !== state.country)) return false;
    }
    const tokens = norm(state.q).split(/\s+/).filter(Boolean);
    if (tokens.some((token) => !flight.hay.includes(token))) return false;
    return true;
  }

  function sorted(list) {
    const copy = list.slice();
    const byDate = (a, b, dir) => dir * a.date.localeCompare(b.date) || dir * a.dep.localeCompare(b.dep) || dir * (a.id - b.id);
    if (state.sort === "date-asc") copy.sort((a, b) => byDate(a, b, 1));
    else if (state.sort === "duration-desc") copy.sort((a, b) => b.minutes - a.minutes || byDate(b, a, 1));
    else if (state.sort === "distance-desc") copy.sort((a, b) => (b.km || -1) - (a.km || -1) || byDate(b, a, 1));
    else if (state.sort === "airline") copy.sort((a, b) => a.airline.localeCompare(b.airline, "pt") || byDate(b, a, 1));
    else copy.sort((a, b) => byDate(b, a, 1));
    return copy;
  }

  function isFiltered() {
    return Boolean(
      state.q || state.years.size || state.airlines.size || state.family || state.country ||
      state.from || state.to || state.via || state.seat || state.cabin || state.reason || state.notes
    );
  }

  function resetFilters() {
    state.q = "";
    state.years.clear();
    state.airlines.clear();
    state.family = "";
    state.country = "";
    state.from = "";
    state.to = "";
    state.via = "";
    state.seat = "";
    state.cabin = "";
    state.reason = "";
    state.notes = false;
  }

  function toggleMember(set, value, universeSize) {
    if (set.size === 0) {
      set.add(value);
      return;
    }
    if (set.has(value)) set.delete(value);
    else set.add(value);
    if (set.size === 0 || set.size === universeSize) set.clear();
  }

  function fillSelect(select, options, placeholder) {
    const current = select.value;
    select.replaceChildren();
    const first = document.createElement("option");
    first.value = "";
    first.textContent = placeholder;
    select.append(first);
    for (const option of options) {
      const node = document.createElement("option");
      node.value = option.value;
      node.textContent = option.label;
      select.append(node);
    }
    select.value = options.some((option) => option.value === current) ? current : "";
  }

  function buildControls() {
    const maxYear = Math.max(...yearCounts.values());
    els.timeline.replaceChildren();
    for (const year of years) {
      const count = yearCounts.get(year);
      const button = document.createElement("button");
      button.type = "button";
      button.className = "year-btn";
      button.dataset.year = year;
      button.title = `${year}: ${count} voos`;
      button.innerHTML = `<span class="n">${count}</span><span class="bar-track"><span class="bar" style="height:${Math.max(8, Math.round((count / maxYear) * 100))}%"></span></span><span class="y">${year}</span>`;
      button.addEventListener("click", () => {
        toggleMember(state.years, year, years.length);
        apply();
      });
      els.timeline.append(button);
    }

    els.airlines.replaceChildren();
    for (const code of airlineCodes) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "chip";
      button.dataset.code = code;
      button.innerHTML = `<i style="background:${AIRLINE_COLOR[code] || "#64748b"}"></i>${esc(shortAirline(code))} <span>${airlineCounts.get(code)}</span>`;
      button.addEventListener("click", () => {
        toggleMember(state.airlines, code, airlineCodes.length);
        apply();
      });
      els.airlines.append(button);
    }

    const airportOptions = usedIata.map((code) => ({ value: code, label: `${AIRPORTS[code].city} · ${code}` }));
    fillSelect(els.family, families.map((family) => ({ value: family, label: family })), "Todas");
    fillSelect(els.country, countries.map((country) => ({ value: country, label: country })), "Todos");
    fillSelect(els.from, airportOptions, "Todos");
    fillSelect(els.to, airportOptions, "Todos");
    fillSelect(els.via, airportOptions, "Qualquer");
  }

  function syncForm() {
    els.q.value = state.q;
    els.family.value = state.family;
    els.country.value = state.country;
    els.from.value = state.from;
    els.to.value = state.to;
    els.via.value = state.via;
    els.seat.value = state.seat;
    els.cabin.value = state.cabin;
    els.reason.value = state.reason;
    els.notes.checked = state.notes;
    if (SORTS.has(state.sort)) els.sort.value = state.sort;
  }

  function paintToggles() {
    const yearsOn = state.years.size > 0;
    els.timeline.classList.toggle("is-subset", yearsOn);
    els.timeline.querySelectorAll(".year-btn").forEach((button) => {
      button.setAttribute("aria-pressed", !yearsOn || state.years.has(button.dataset.year) ? "true" : "false");
    });
    const airlinesOn = state.airlines.size > 0;
    els.airlines.classList.toggle("is-subset", airlinesOn);
    els.airlines.querySelectorAll(".chip").forEach((button) => {
      button.setAttribute("aria-pressed", !airlinesOn || state.airlines.has(button.dataset.code) ? "true" : "false");
    });
    els.clear.disabled = !isFiltered();
  }

  function renderStats(list) {
    const minutes = list.reduce((sum, flight) => sum + flight.minutes, 0);
    const distance = list.reduce((sum, flight) => sum + (flight.km || 0), 0);
    const airports = new Set();
    const countrySet = new Set();
    const airlineSet = new Set();
    for (const flight of list) {
      airlineSet.add(flight.airlineCode);
      for (const code of [flight.from, flight.to]) {
        airports.add(code);
        if (AIRPORTS[code]) countrySet.add(AIRPORTS[code].country);
      }
    }
    els.flights.textContent = list.length.toLocaleString("pt-BR");
    els.hours.textContent = formatHours(minutes);
    els.km.textContent = Math.round(distance).toLocaleString("pt-BR");
    els.airports.textContent = airports.size.toLocaleString("pt-BR");
    els.countries.textContent = countrySet.size.toLocaleString("pt-BR");
    els.airlinesStat.textContent = airlineSet.size.toLocaleString("pt-BR");
    els.listTitle.textContent = list.length === 1 ? "1 trecho" : `${list.length.toLocaleString("pt-BR")} trechos`;
  }

  function renderInsight(list) {
    if (!list.length) {
      els.insight.textContent = "Nenhum voo com esses filtros.";
      return;
    }
    const [family, familyCount] = topCount(list.map((flight) => flight.family));
    const routes = new Map();
    for (const flight of list) {
      const key = `${flight.from}>${flight.to}`;
      routes.set(key, (routes.get(key) || 0) + 1);
    }
    const [routeKey, routeCount] = [...routes.entries()].sort((a, b) => b[1] - a[1])[0];
    const [from, to] = routeKey.split(">");
    const longest = list.reduce((best, flight) => ((flight.km || 0) > (best.km || 0) ? flight : best), list[0]);
    const times = routeCount === 1 ? "1 vez" : `${routeCount} vezes`;
    const aircraftTimes = familyCount === 1 ? "1 voo" : `${familyCount} voos`;
    els.insight.textContent = `A aeronave mais frequente é ${family} (${aircraftTimes}). A ligação mais repetida é ${place(from)} → ${place(to)}, ${times}. O trecho mais longo é ${place(longest.from)} → ${place(longest.to)}, ${formatKm(longest.km)}.`;
  }

  function renderTokens() {
    const chips = [];
    if (state.q) chips.push(["q", `“${state.q}”`]);
    [...state.years].sort().forEach((year) => chips.push([`ano:${year}`, year]));
    [...state.airlines].forEach((code) => chips.push([`cia:${code}`, shortAirline(code)]));
    if (state.family) chips.push(["family", state.family]);
    if (state.country) chips.push(["country", state.country]);
    if (state.from) chips.push(["from", `De ${state.from}`]);
    if (state.to) chips.push(["to", `Para ${state.to}`]);
    if (state.via) chips.push(["via", `Por ${state.via}`]);
    if (state.seat !== "") chips.push(["seat", SEAT[state.seat] || "Assento"]);
    if (state.cabin !== "") chips.push(["cabin", CABIN[state.cabin] || "Cabine"]);
    if (state.reason !== "") chips.push(["reason", REASON[state.reason] || "Motivo"]);
    if (state.notes) chips.push(["notes", "Com anotação"]);
    const clear = isFiltered() ? `<button type="button" class="token token-clear" data-clear="all">Limpar</button>` : "";
    els.tokens.innerHTML = chips.map(([key, label]) => `<button type="button" class="token" data-clear="${esc(key)}">${esc(label)} ×</button>`).join("") + clear;
  }

  function detailHTML(flight) {
    const aircraft = flight.aircraft
      ? `${flight.aircraft}${flight.aircraftCode ? ` · ${flight.aircraftCode}` : ""}`
      : "Não informada";
    const cells = [
      ["Rota", `${longPlace(flight.from)} → ${longPlace(flight.to)}`],
      ["Horário", timeHTML(flight), true],
      ["Duração", formatDuration(flight.minutes)],
      ["Distância", formatKm(flight.km)],
      ["Companhia", flight.airline],
      ["Aeronave", aircraft],
      ["Matrícula", regHTML(flight.registration), true],
      ["Assento", seatLine(flight)],
      ["Cabine", CABIN[flight.cabin] || "Não informada"],
      ["Motivo", REASON[flight.reason] || "Não informado"],
    ];
    if (flight.note) cells.push(["Anotação", flight.note]);
    return cells.map(([label, value, html]) => `<div><small>${esc(label)}</small><span>${html ? value : esc(value)}</span></div>`).join("");
  }

  function renderList(list) {
    if (!list.length) {
      els.list.innerHTML = `<p class="empty">Nenhum voo encontrado. <button type="button" id="reset-empty">Limpar filtros</button></p>`;
      return;
    }
    els.list.innerHTML = list.map((flight) => {
      const open = flight.id === state.activeId;
      const color = AIRLINE_COLOR[flight.airlineCode] || "#64748b";
      const flightNo = flight.flight ? esc(flight.flight) : "Sem número";
      const aircraft = flight.aircraft ? `<span>${esc(flight.aircraft)}</span>` : "";
      const note = flight.note ? `<p class="note-preview">${esc(flight.note)}</p>` : "";
      return `<article class="flight${open ? " is-open is-hot" : ""}" id="voo-${flight.id}" data-id="${flight.id}">
        <div class="flight-hit" role="button" tabindex="0" aria-expanded="${open ? "true" : "false"}">
          <time datetime="${flight.date}">${formatDate(flight.date)}</time>
          <div class="route">
            <span class="ap"><b>${esc(flight.from)}</b><small>${esc(shortPlace(flight.from))}</small></span>
            <span class="arrow" aria-hidden="true"></span>
            <span class="ap"><b>${esc(flight.to)}</b><small>${esc(shortPlace(flight.to))}</small></span>
          </div>
          <div class="meta">
            <span class="who"><i class="dot" style="background:${color}"></i>${esc(shortAirline(flight.airlineCode))} · ${flightNo}</span>
            ${aircraft}
            <span class="nums">${formatDuration(flight.minutes)} · ${formatKm(flight.km)}</span>
          </div>
          ${note}
        </div>
        <div class="detail"${open ? "" : " hidden"}>${detailHTML(flight)}</div>
      </article>`;
    }).join("");
    els.list.scrollTop = 0;
  }

  function paintRows() {
    els.list.querySelectorAll(".flight").forEach((row) => {
      const id = Number(row.dataset.id);
      const open = id === state.activeId;
      row.classList.toggle("is-open", open);
      row.classList.toggle("is-hot", open || id === state.hoverId);
      row.querySelector(".flight-hit").setAttribute("aria-expanded", open ? "true" : "false");
      row.querySelector(".detail").hidden = !open;
    });
  }

  function routePopup(group) {
    const km = formatKm(group.flights[0].km);
    const items = group.flights
      .slice()
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, 6)
      .map((flight) => `<button type="button" data-open="${flight.id}">${esc(formatDate(flight.date))} · ${esc(flight.flight || "sem número")} · ${formatDuration(flight.minutes)}</button>`)
      .join("");
    const extra = group.flights.length > 6 ? `<p>+ ${group.flights.length - 6} na lista</p>` : "";
    const count = group.flights.length === 1 ? "1 voo" : `${group.flights.length} voos`;
    return `<div class="pop"><strong>${esc(group.from)} → ${esc(group.to)}</strong><p>${esc(shortAirline(group.airlineCode))} · ${count} · ${km}</p>${items}${extra}</div>`;
  }

  function airportPopup(code, counts) {
    const airport = AIRPORTS[code];
    const total = counts.dep + counts.arr;
    const moves = total === 1 ? "1 movimento" : `${total} movimentos`;
    return `<div class="pop"><strong>${esc(airport.city)} ${esc(code)}</strong><p>${esc(airport.name)} · ${esc(airport.country)}<br>${counts.dep} partidas · ${counts.arr} chegadas · ${moves}</p><button type="button" data-via="${esc(code)}">Ver voos por aqui</button></div>`;
  }

  function drawRoutes(list) {
    routeLayer.clearLayers();
    geometry.clear();
    const groups = new Map();
    for (const flight of list) {
      if (!AIRPORTS[flight.from] || !AIRPORTS[flight.to] || flight.from === flight.to) continue;
      const key = `${flight.from}>${flight.to}>${flight.airlineCode}`;
      if (!groups.has(key)) {
        groups.set(key, { from: flight.from, to: flight.to, airlineCode: flight.airlineCode, flights: [] });
      }
      groups.get(key).flights.push(flight);
    }
    const ordered = [...groups.values()].sort((a, b) => b.flights.length - a.flights.length);
    const seen = new Map();
    for (const group of ordered) {
      const od = `${group.from}>${group.to}`;
      const index = seen.get(od) || 0;
      seen.set(od, index + 1);
      const distance = group.flights[0].km || haversine(AIRPORTS[group.from], AIRPORTS[group.to]);
      const latlngs = offsetRoute(AIRPORTS[group.from], AIRPORTS[group.to], bulgeKm(distance, index));
      group.flights.forEach((flight) => geometry.set(flight.id, latlngs));
      const line = L.polyline(latlngs, {
        color: AIRLINE_COLOR[group.airlineCode] || "#64748b",
        weight: Math.min(5.5, 1.6 + Math.sqrt(group.flights.length) * 1.2),
        opacity: 0.80,
        smoothFactor: 0.4,
        lineCap: "round",
        lineJoin: "round",
      });
      line.bindPopup(routePopup(group), { className: "fd-popup", maxWidth: 300 });
      line.addTo(routeLayer);
    }
  }

  function drawAirports(list) {
    airportLayer.clearLayers();
    const stats = new Map();
    for (const flight of list) {
      for (const end of ["from", "to"]) {
        const code = flight[end];
        if (!AIRPORTS[code]) continue;
        if (!stats.has(code)) stats.set(code, { dep: 0, arr: 0 });
        stats.get(code)[end === "from" ? "dep" : "arr"] += 1;
      }
    }
    for (const [code, counts] of stats) {
      const airport = AIRPORTS[code];
      const total = counts.dep + counts.arr;
      const radius = Math.min(16, 4.5 + Math.sqrt(total) * 1.7);
      const marker = L.circleMarker([airport.lat, airport.lon], {
        radius,
        color: "#ffffff",
        weight: 2,
        fillColor: "#0f172a",
        fillOpacity: 0.92,
      });
      marker.bindTooltip(`${code} · ${airport.city}`, { direction: "top", offset: [0, -8] });
      marker.bindPopup(airportPopup(code, counts), { className: "fd-popup", maxWidth: 280 });
      marker.addTo(airportLayer);
    }
  }

  function drawHighlight() {
    highlightLayer.clearLayers();
    const id = state.hoverId || state.activeId;
    const latlngs = id && geometry.get(id);
    if (!latlngs) return;
    L.polyline(latlngs, { color: "#06b6d4", weight: 10, opacity: 0.28, interactive: false, lineCap: "round" }).addTo(highlightLayer);
    L.polyline(latlngs, { color: "#ffffff", weight: 6.5, opacity: 0.95, interactive: false, lineCap: "round" }).addTo(highlightLayer);
    L.polyline(latlngs, { color: "#0052ff", weight: 3.5, opacity: 1, interactive: false, lineCap: "round" }).addTo(highlightLayer);
  }

  function fitMap(list) {
    const coords = [];
    const seen = new Set();
    for (const flight of list) {
      for (const code of [flight.from, flight.to]) {
        if (seen.has(code) || !AIRPORTS[code]) continue;
        seen.add(code);
        coords.push([AIRPORTS[code].lat, AIRPORTS[code].lon]);
      }
    }
    els.mapEmpty.hidden = coords.length > 0;
    if (!coords.length) return;
    if (coords.length === 1) map.setView(coords[0], 5, { animate: false });
    else map.fitBounds(coords, { padding: [34, 34], maxZoom: 6, animate: false });
  }

  function panToFlight(flight) {
    const from = AIRPORTS[flight.from];
    const to = AIRPORTS[flight.to];
    if (!from || !to) return;
    map.fitBounds([[from.lat, from.lon], [to.lat, to.lon]], {
      padding: [48, 48],
      maxZoom: 5,
      animate: !reduceMotion,
    });
  }

  function renderLegend(list) {
    const counts = new Map();
    for (const flight of list) counts.set(flight.airlineCode, (counts.get(flight.airlineCode) || 0) + 1);
    const codes = [...counts.entries()].sort((a, b) => b[1] - a[1]);
    els.legend.hidden = codes.length === 0;
    els.legend.replaceChildren();
    for (const [code, count] of codes) {
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.code = code;
      button.innerHTML = `<i style="background:${AIRLINE_COLOR[code] || "#64748b"}"></i>${esc(shortAirline(code))}<em>${count}</em>`;
      button.addEventListener("click", () => {
        toggleMember(state.airlines, code, airlineCodes.length);
        apply();
      });
      els.legend.append(button);
    }
  }

  function writeURL() {
    const params = new URLSearchParams();
    if (state.q) params.set("q", state.q);
    if (state.years.size) params.set("ano", [...state.years].sort().join(","));
    if (state.airlines.size) params.set("cia", [...state.airlines].join(","));
    if (state.family) params.set("aviao", state.family);
    if (state.country) params.set("pais", state.country);
    if (state.from) params.set("de", state.from);
    if (state.to) params.set("para", state.to);
    if (state.via) params.set("em", state.via);
    if (state.seat !== "") params.set("assento", state.seat);
    if (state.cabin !== "") params.set("classe", state.cabin);
    if (state.reason !== "") params.set("motivo", state.reason);
    if (state.notes) params.set("nota", "1");
    if (state.sort !== "date-desc") params.set("ordem", state.sort);
    if (state.activeId) params.set("voo", String(state.activeId));
    const url = new URL(location.href);
    url.search = params.toString();
    history.replaceState(null, "", url);
  }

  function readURL() {
    const params = new URLSearchParams(location.search);
    state.q = params.get("q") || "";
    state.years = new Set((params.get("ano") || "").split(",").filter((year) => years.includes(year)));
    state.airlines = new Set((params.get("cia") || "").split(",").filter((code) => airlineCodes.includes(code)));
    const family = params.get("aviao") || "";
    state.family = families.includes(family) ? family : "";
    const country = params.get("pais") || "";
    state.country = countries.includes(country) ? country : "";
    const known = (code) => (code && AIRPORTS[code] ? code : "");
    state.from = known(params.get("de"));
    state.to = known(params.get("para"));
    state.via = known(params.get("em"));
    state.seat = ["0", "1", "2", "3"].includes(params.get("assento")) ? params.get("assento") : "";
    state.cabin = ["0", "1", "2", "3", "4"].includes(params.get("classe")) ? params.get("classe") : "";
    state.reason = ["0", "1", "2", "3", "4"].includes(params.get("motivo")) ? params.get("motivo") : "";
    state.notes = params.get("nota") === "1";
    state.sort = SORTS.has(params.get("ordem")) ? params.get("ordem") : "date-desc";
    const open = Number(params.get("voo"));
    state.activeId = byId.has(open) ? open : null;
  }

  function apply({ fit = true } = {}) {
    visible = sorted(flights.filter(passes));
    renderStats(visible);
    renderInsight(visible);
    paintToggles();
    renderTokens();
    renderList(visible);
    drawRoutes(visible);
    drawAirports(visible);
    drawHighlight();
    renderLegend(visible);
    if (fit) fitMap(visible);
    writeURL();
  }

  function selectFlight(id, { toggle = false, pan = false } = {}) {
    if (toggle && state.activeId === id) state.activeId = null;
    else state.activeId = id;
    state.hoverId = state.activeId;
    paintRows();
    drawHighlight();
    writeURL();
    const flight = byId.get(state.activeId);
    if (pan && flight) {
      panToFlight(flight);
      const row = document.getElementById(`voo-${flight.id}`);
      if (row) row.scrollIntoView({ block: "nearest", behavior: reduceMotion ? "auto" : "smooth" });
    }
  }

  function clearKey(key) {
    if (key === "all") resetFilters();
    else if (key === "q") state.q = "";
    else if (key === "family") state.family = "";
    else if (key === "country") state.country = "";
    else if (key === "from") state.from = "";
    else if (key === "to") state.to = "";
    else if (key === "via") state.via = "";
    else if (key === "seat") state.seat = "";
    else if (key === "cabin") state.cabin = "";
    else if (key === "reason") state.reason = "";
    else if (key === "notes") state.notes = false;
    else if (key.startsWith("ano:")) state.years.delete(key.slice(4));
    else if (key.startsWith("cia:")) state.airlines.delete(key.slice(4));
    syncForm();
    apply();
  }

  function initMap() {
    map = L.map("map", { scrollWheelZoom: false, zoomControl: false, maxZoom: 16 });
    L.control.zoom({ position: "topright" }).addTo(map);
    L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}", {
      attribution: "Mapa &copy; Esri",
      maxZoom: 16,
    }).addTo(map);
    L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}", {
      maxZoom: 16,
      pane: "tilePane",
    }).addTo(map);
    routeLayer = L.layerGroup().addTo(map);
    highlightLayer = L.layerGroup().addTo(map);
    airportLayer = L.layerGroup().addTo(map);
    map.setView([-14.5, -48], 4);
    map.on("popupopen", (event) => {
      event.popup.getElement().addEventListener("click", onPopupClick);
    });
    let lastMapSize = "";
    const refreshMapSize = () => {
      const box = document.querySelector(".map-wrap").getBoundingClientRect();
      const size = `${Math.round(box.width)}x${Math.round(box.height)}`;
      if (!box.width || size === lastMapSize) return;
      lastMapSize = size;
      map.invalidateSize();
    };
    window.addEventListener("resize", refreshMapSize);
    if (window.ResizeObserver) {
      new ResizeObserver(refreshMapSize).observe(document.querySelector(".map-wrap"));
    }
  }

  function onPopupClick(event) {
    const via = event.target.closest("[data-via]");
    const open = event.target.closest("[data-open]");
    if (via) {
      state.via = via.dataset.via;
      syncForm();
      apply();
      map.closePopup();
    } else if (open) {
      selectFlight(Number(open.dataset.open), { pan: false });
      map.closePopup();
      const row = document.getElementById(`voo-${open.dataset.open}`);
      if (row) row.scrollIntoView({ block: "nearest", behavior: reduceMotion ? "auto" : "smooth" });
    }
  }

  function bind() {
    document.getElementById("filter-form").addEventListener("submit", (event) => event.preventDefault());
    els.q.addEventListener("input", () => {
      state.q = els.q.value;
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => apply(), 80);
    });
    for (const [element, key] of [
      [els.family, "family"],
      [els.country, "country"],
      [els.from, "from"],
      [els.to, "to"],
      [els.via, "via"],
      [els.seat, "seat"],
      [els.cabin, "cabin"],
      [els.reason, "reason"],
    ]) {
      element.addEventListener("change", () => {
        state[key] = element.value;
        apply();
      });
    }
    els.notes.addEventListener("change", () => {
      state.notes = els.notes.checked;
      apply();
    });
    els.sort.addEventListener("change", () => {
      state.sort = els.sort.value;
      apply({ fit: false });
    });
    els.clear.addEventListener("click", () => {
      resetFilters();
      syncForm();
      apply();
    });
    document.getElementById("all-years").addEventListener("click", () => {
      state.years.clear();
      apply();
    });
    document.getElementById("all-airlines").addEventListener("click", () => {
      state.airlines.clear();
      apply();
    });
    els.tokens.addEventListener("click", (event) => {
      const button = event.target.closest("[data-clear]");
      if (!button) return;
      clearKey(button.dataset.clear);
    });
    els.list.addEventListener("click", (event) => {
      if (event.target.closest("#reset-empty")) {
        resetFilters();
        syncForm();
        apply();
        return;
      }
      const hit = event.target.closest(".flight-hit");
      if (!hit) return;
      selectFlight(Number(hit.closest(".flight").dataset.id), { toggle: true, pan: true });
    });
    els.list.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" && event.key !== " ") return;
      const hit = event.target.closest(".flight-hit");
      if (!hit) return;
      event.preventDefault();
      selectFlight(Number(hit.closest(".flight").dataset.id), { toggle: true, pan: true });
    });
    els.list.addEventListener("mouseover", (event) => {
      const row = event.target.closest(".flight");
      const id = row ? Number(row.dataset.id) : null;
      if (id === state.hoverId) return;
      state.hoverId = id;
      paintRows();
      drawHighlight();
    });
    els.list.addEventListener("mouseleave", () => {
      state.hoverId = null;
      paintRows();
      drawHighlight();
    });
    document.getElementById("fit").addEventListener("click", () => fitMap(visible));
    window.addEventListener("keydown", (event) => {
      if (event.key === "/" && document.activeElement !== els.q) {
        event.preventDefault();
        els.q.focus();
      }
    });
  }

  function intro() {
    const dates = flights.map((flight) => flight.date).sort();
    els.lede.textContent = flights.length
      ? `${flights.length.toLocaleString("pt-BR")} trechos entre ${formatDate(dates[0])} e ${formatDate(dates[dates.length - 1])}.`
      : "Nenhum voo no diário.";
    if (window.FLIGHT_META && window.FLIGHT_META.source) els.source.textContent = window.FLIGHT_META.source;
  }

  function syncFilterPanel() {
    const details = document.getElementById("filter-details");
    const desktop = matchMedia("(min-width: 981px)").matches;
    if (desktop) details.open = true;
  }

  intro();
  buildControls();
  readURL();
  syncForm();
  initMap();
  bind();
  const desktopQuery = matchMedia("(min-width: 981px)");
  if (!desktopQuery.matches) document.getElementById("filter-details").open = false;
  desktopQuery.addEventListener("change", syncFilterPanel);
  apply();
  requestAnimationFrame(() => map.invalidateSize());
})();
