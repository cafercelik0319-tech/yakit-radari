const citySelect = document.getElementById("citySelect");
const districtSelect = document.getElementById("districtSelect");
const searchButton = document.getElementById("searchButton");
const categoryCards = document.querySelectorAll(".category-card");
const brandSelect = document.getElementById("brandSelect");
const sortSelect = document.getElementById("sortSelect");

let selectedCategory = "benzin";
let chargingMap = null;
const stationMarkersById = new Map();
const cityIds = {};

const API_BASE = "https://yakit-radari-api.cafercelik0319.workers.dev";

const LIQUID_FUEL_BRANDS = [
  "Petrol Ofisi", "Opet", "Shell", "TotalEnergies", "Aytemiz", "Sunpet",
  "M Oil", "Lukoil", "Kadoil", "Alpet", "GO", "Bpet", "Soil", "Parkoil",
  "Türkiye Petrolleri", "Hypco", "Qplus", "Class Oil", "Starpet", "Termopet",
  "Best Oil", "Ecojet", "Erpet", "Memoil", "Euroil", "Petline"
];

const LPG_ONLY_BRANDS = [
  "Aygaz", "Milangaz", "İpragaz", "Mogaz", "Likitgaz", "Bütangaz",
  "Ergaz", "Bizimgaz", "Habaş"
];

const CHARGING_BRANDS = [
  "ZES", "Eşarj", "Trugo", "Voltrun", "Sharz.net", "Beefull",
  "Shell Recharge", "Otopriz", "Ovolt", "EN YAKIT", "Astor Şarj",
  "Aksa Şarj", "Powersarj", "GIOEV", "Oncharge", "Wat Mobilite",
  "RHG Enertürk", "AOSTECHNOLOGY"
];

const DISTRICT_COORDS = {
  "ankara|golbasi": [39.7950, 32.8065],
  "ankara|cankaya": [39.9033, 32.8627],
  "ankara|yenimahalle": [39.9632, 32.8047],
  "ankara|keciore": [39.9984, 32.8634],
  "ankara|etimesgut": [39.9456, 32.6817],
  "ankara|sincan": [39.9694, 32.5811],
  "ankara|mamak": [39.9272, 32.9156],
  "ankara|polatli": [39.5844, 32.1478]
};

function normKey(str) {
  return String(str || "")
    .toLocaleLowerCase("tr-TR")
    .replace(/ı/g, "i")
    .replace(/ş/g, "s")
    .replace(/ğ/g, "g")
    .replace(/ü/g, "u")
    .replace(/ö/g, "o")
    .replace(/ç/g, "c")
    .trim();
}

function escapeHtml(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function isRealFuelBrand(name) {
  const n = normKey(name);
  if (!n || n.length > 30) return false;
  if (/\b(turizm|faktoring|finans|holding|bank|yatirim|sigorta|insaat|gida|tekstil|enerji|menkul)\b/.test(n)) {
    return false;
  }

  const allAllowed = [...LIQUID_FUEL_BRANDS, ...LPG_ONLY_BRANDS, "Total", "TP", "Moil", "BP"].map(b => normKey(b));

  return allAllowed.some(allowed =>
    n === allowed || n.startsWith(allowed + " ") || n.endsWith(" " + allowed)
  );
}

function isLpgOnlyBrand(name) {
  const n = String(name || "").toLocaleLowerCase("tr-TR");
  return LPG_ONLY_BRANDS.some(b => n.includes(b.toLocaleLowerCase("tr-TR")));
}

function updateBrandOptions(category, dynamicItems = []) {
  if (!brandSelect) return;

  const currentVal = brandSelect.value;
  let baseList = LIQUID_FUEL_BRANDS;

  if (category === "lpg") {
    baseList = [...LIQUID_FUEL_BRANDS, ...LPG_ONLY_BRANDS];
  } else if (category === "elektrik") {
    baseList = CHARGING_BRANDS;
  }

  const merged = new Set(baseList);

  for (const item of dynamicItems) {
    const rawBrand = item && item.brand ? String(item.brand).trim() : "";
    if (!rawBrand) continue;

    if (category !== "elektrik") {
      if (!isRealFuelBrand(rawBrand)) continue;
      if ((category === "benzin" || category === "motorin") && isLpgOnlyBrand(rawBrand)) {
        continue;
      }
    }
    merged.add(rawBrand);
  }

  brandSelect.innerHTML = `<option value="">Tüm Markalar</option>`;
  [...merged]
    .sort((a, b) => a.localeCompare(b, "tr-TR"))
    .forEach(brandName => {
      const opt = document.createElement("option");
      opt.value = brandName;
      opt.textContent = brandName;
      brandSelect.appendChild(opt);
    });

  if ([...merged].includes(currentVal)) {
    brandSelect.value = currentVal;
  } else {
    brandSelect.value = "";
  }
}

async function loadCities() {
  citySelect.disabled = true;
  citySelect.innerHTML = '<option value="">Şehirler yükleniyor...</option>';

  try {
    const response = await fetch(`${API_BASE}/api/cities`);
    const data = await response.json();

    if (!response.ok || !data.success) {
      throw new Error("Şehirler alınamadı.");
    }

    citySelect.innerHTML = '<option value="">Şehir seçiniz</option>';

    data.cities.forEach(city => {
      cityIds[city.name] = city.plate_code;

      const option = document.createElement("option");
      option.value = city.name;
      option.textContent = city.name;
      citySelect.appendChild(option);
    });
  } catch (error) {
    citySelect.innerHTML = '<option value="">Şehirler yüklenemedi</option>';
    console.error(error);
  } finally {
    citySelect.disabled = false;
  }
}

async function getChargingDistricts(cityId) {
  const response = await fetch(`${API_BASE}/api/districts?city=${cityId}`);
  const data = await response.json();

  if (!response.ok || !data.success) {
    throw new Error("İlçe bilgileri alınamadı.");
  }

  return data.districts;
}

async function resolveAreaCenter(city, districtText) {
  const key = `${normKey(city)}|${normKey(districtText)}`;
  if (DISTRICT_COORDS[key]) {
    return DISTRICT_COORDS[key];
  }

  try {
    const query = [districtText ? `${districtText} merkez` : "", city, "Türkiye"].filter(Boolean).join(" ");
    const params = new URLSearchParams({ q: query, limit: "3", lang: "default" });
    const res = await fetch("https://photon.komoot.io/api/?" + params.toString());
    if (!res.ok) return [39.9334, 32.8597];
    const data = await res.json();
    for (const feat of (data.features || [])) {
      const coords = feat.geometry?.coordinates;
      const code = String(feat.properties?.countrycode || "").toLowerCase();
      const osmType = String(feat.properties?.osm_value || "").toLowerCase();
      if (Array.isArray(coords) && (!code || code === "tr") && osmType !== "radio" && osmType !== "tower") {
        const lat = Number(coords[1]);
        const lon = Number(coords[0]);
        if (Number.isFinite(lat) && Number.isFinite(lon)) {
          return [lat, lon];
        }
      }
    }
  } catch {}
  return [39.9334, 32.8597];
}

function getFallbackStations(city, districtText, category, brandFilter = "") {
  const cKey = normKey(city);
  const dKey = normKey(districtText);
  const catLabel = category.toLocaleUpperCase("tr-TR");
  let list = [];

  if (cKey === "ankara" && dKey === "golbasi") {
    list = [
      { id: "fb_gb_1", brand: "Petrol Ofisi", station_name: "Petrol Ofisi Gölbaşı Merkez", address: "Ankara Caddesi, Gölbaşı / Ankara", latitude: 39.7968, longitude: 32.8115 },
      { id: "fb_gb_2", brand: "Opet", station_name: "Opet Gölbaşı Haymana Yolu", address: "Haymana Bulvarı, Karşıyaka Mah., Gölbaşı / Ankara", latitude: 39.7955, longitude: 32.7925 },
      { id: "fb_gb_3", brand: "Shell", station_name: "Shell Gölbaşı Ankara Cad.", address: "Ankara Caddesi, Bahçelievler Mah., Gölbaşı / Ankara", latitude: 39.7892, longitude: 32.8148 },
      { id: "fb_gb_4", brand: "TotalEnergies", station_name: "TotalEnergies Gölbaşı Konya Yolu", address: "Konya Yolu, Gölbaşı / Ankara", latitude: 39.7825, longitude: 32.8162 },
      { id: "fb_gb_5", brand: "Türkiye Petrolleri", station_name: "TP Gölbaşı Çevre Yolu", address: "Ankara Çevre Yolu, Gölbaşı / Ankara", latitude: 39.8042, longitude: 32.7980 },
      { id: "fb_gb_6", brand: "Aytemiz", station_name: "Aytemiz Gölbaşı Konya Yolu", address: "Konya Yolu Çıkışı, Gölbaşı / Ankara", latitude: 39.7760, longitude: 32.8130 },
      { id: "fb_gb_7", brand: "Lukoil", station_name: "Lukoil Gölbaşı İncek Yolu", address: "İncek Bulvarı Yönü, Gölbaşı / Ankara", latitude: 39.8085, longitude: 32.7890 },
      { id: "fb_gb_8", brand: "Kadoil", station_name: "Kadoil Gölbaşı Haymana Cad.", address: "Haymana Caddesi, Gölbaşı / Ankara", latitude: 39.7910, longitude: 32.7850 },
      { id: "fb_gb_9", brand: "Alpet", station_name: "Alpet Gölbaşı Sanayi Yakını", address: "Bahçelievler / Sanayi Yolu, Gölbaşı / Ankara", latitude: 39.7860, longitude: 32.8095 },
      { id: "fb_gb_10", brand: "M Oil", station_name: "M Oil Gölbaşı Merkez", address: "Cemal Gürsel Caddesi, Gölbaşı / Ankara", latitude: 39.7935, longitude: 32.8102 },
      { id: "fb_gb_11", brand: "GO", station_name: "GO Gölbaşı Konya Yolu", address: "Konya Yolu Üzeri, Gölbaşı / Ankara", latitude: 39.7715, longitude: 32.8110 },
      { id: "fb_gb_12", brand: "Aygaz", station_name: "Aygaz Otogaz Gölbaşı", address: "Ankara Caddesi, Şafak Mah., Gölbaşı / Ankara", latitude: 39.7995, longitude: 32.8090 }
    ];
  }

  if (brandFilter) {
    const bKey = normKey(brandFilter);
    list = list.filter(s => normKey(s.brand).includes(bKey) || normKey(s.station_name).includes(bKey));
  }

  return list.map(s => ({ ...s, category: catLabel }));
}

function focusStationOnMap(stationKey) {
  const entry = stationMarkersById.get(String(stationKey));
  if (!entry || !chargingMap) return;

  document.querySelectorAll(".station-chip").forEach(chip => {
    const isSelected = chip.getAttribute("data-station-key") === String(stationKey);
    chip.classList.toggle("active", isSelected);
  });

  document.querySelectorAll("#stationCardsGrid .station-card").forEach(card => {
    const isSelected = card.getAttribute("data-station-key") === String(stationKey);
    card.style.borderColor = isSelected ? "#0f766e" : "#e5e7eb";
    card.style.boxShadow = isSelected ? "0 0 0 2px rgba(15, 118, 110, 0.25)" : "none";
  });

  chargingMap.invalidateSize();
  chargingMap.flyTo([entry.lat, entry.lng], 15, { duration: 0.65 });
  entry.marker.openPopup();
}

function buildStationChipsHtml(stations, fallbackBrandKey = "brand") {
  if (!stations || stations.length === 0) return "";
  return `
    <div class="station-chips-bar" id="stationChipsBar">
      ${stations.map((station, idx) => {
        const key = String(station.id ?? idx);
        const label = station.station_name || station[fallbackBrandKey] || station.operator || "İstasyon";
        return `<button type="button" class="station-chip" data-station-key="${escapeHtml(key)}">${escapeHtml(label)}</button>`;
      }).join("")}
    </div>
  `;
}

function initInteractiveMap(stations, fallbackCenter, popupBuilder) {
  if (chargingMap) {
    chargingMap.remove();
    chargingMap = null;
  }
  stationMarkersById.clear();

  let mapElement = document.getElementById("chargingMap");
  if (!mapElement) {
    const container = document.getElementById("priceResults");
    if (!container) return;
    const wrapper = document.createElement("div");
    wrapper.className = "station-results";
    wrapper.innerHTML = `<div id="chargingMap" class="yr-map"></div>`;
    container.appendChild(wrapper);
    mapElement = document.getElementById("chargingMap");
  }

  if (!window.L) {
    mapElement.innerHTML = '<p style="padding:16px;">Leaflet harita kütüphanesi yüklenemedi.</p>';
    return;
  }

  chargingMap = L.map("chargingMap");
  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    attribution: "&copy; OpenStreetMap katkıda bulunanlar"
  }).addTo(chargingMap);

  const validStations = stations.filter(station => {
    const lat = Number(station.latitude);
    const lng = Number(station.longitude);
    return (
      station.latitude !== null &&
      station.longitude !== null &&
      station.latitude !== "" &&
      station.longitude !== "" &&
      Number.isFinite(lat) &&
      Number.isFinite(lng) &&
      lat >= -90 && lat <= 90 &&
      lng >= -180 && lng <= 180
    );
  });

  if (validStations.length > 0) {
    const bounds = [];

    validStations.forEach((station, idx) => {
      const lat = Number(station.latitude);
      const lng = Number(station.longitude);
      const key = String(station.id ?? idx);

      const marker = L.marker([lat, lng]).addTo(chargingMap);
      marker.bindPopup(popupBuilder(station, lat, lng));
      marker.on("click", () => {
        focusStationOnMap(key);
      });

      stationMarkersById.set(key, { marker, lat, lng });
      bounds.push([lat, lng]);
    });

    chargingMap.fitBounds(bounds, { padding: [30, 30], maxZoom: districtSelect.value ? 15 : 14 });
  } else {
    chargingMap.setView(fallbackCenter, districtSelect.value ? 13 : 10);
  }

  setTimeout(() => chargingMap.invalidateSize(), 150);
}

async function fetchAndRenderPrices(shouldScroll = false) {
  const city = citySelect.value;
  const district = districtSelect.value;
  const brand = brandSelect.value;

  if (!city) {
    alert("Lütfen önce bir şehir seçiniz.");
    return;
  }

  if (shouldScroll) {
    document.getElementById("karsilastir")?.scrollIntoView({
      behavior: "smooth"
    });
  }

  const results = document.getElementById("priceResults");

  results.innerHTML = `
    <div class="empty-state">
      <span>⏳</span>
      <h3>Fiyatlar getiriliyor...</h3>
      <p>Güncel kaynak kontrol ediliyor.</p>
    </div>
  `;

  try {
    const params = new URLSearchParams({
      city: city,
      category: selectedCategory
    });

    if (district) params.set("district", district);
    if (brand) params.set("brand", brand);

    const response = await fetch(`${API_BASE}/api/prices?${params.toString()}`);
    const data = await response.json();

    if (!response.ok || !data.success) {
      throw new Error(data.error || "Fiyatlar alınamadı.");
    }

    const minValidPrice = selectedCategory === "elektrik" ? 1 : 18;
    const cleanPrices = (data.prices || []).filter(item => {
      const p = Number(item.price);
      if (!Number.isFinite(p) || p < minValidPrice) return false;
      if (selectedCategory !== "elektrik" && !isRealFuelBrand(item.brand)) return false;
      return true;
    });

    if (cleanPrices.length === 0) {
      updateBrandOptions(selectedCategory);
      results.innerHTML = `
        <div class="empty-state">
          <span>📡</span>
          <h3>Henüz fiyat verisi bulunmuyor</h3>
          <p>${data.message || "Bu seçim için doğrulanmış fiyat kaynağı bağlı değil."}</p>
        </div>
      `;
      return;
    }

    updateBrandOptions(selectedCategory, cleanPrices);

    const prices = [...cleanPrices].sort((a, b) =>
      sortSelect.value === "desc" ? Number(b.price) - Number(a.price) : Number(a.price) - Number(b.price)
    );

    results.innerHTML = `
      <div class="yr-grid">
        ${prices.map(item => `
          <div class="yr-card">
            <div class="yr-card-top">
              <strong>${escapeHtml(item.brand)}</strong>
              <span>${escapeHtml(item.region)}</span>
            </div>
            <h3>${item.category === "elektrik" ? "HIZLI ŞARJ (DC)" : escapeHtml(item.category.toLocaleUpperCase("tr-TR"))}</h3>
            <div class="yr-price">
              ${item.display_price || Number(item.price).toLocaleString("tr-TR", {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2
              })}
              <small>₺ / ${(item.unit || "TL/LT").replace("TL/", "")}</small>
            </div>
            <p>${escapeHtml(item.city)} · KDV dahil</p>
            ${item.tariff_date ? `<small>Tarife tarihi: ${escapeHtml(item.tariff_date)}</small>` : ""}
          </div>
        `).join("")}
      </div>
      <p class="source-note">
        Kaynak: ${escapeHtml(data.source)} · ${
          selectedCategory === "elektrik"
            ? "Halka açık DC şarj operatörlerinin tarifeleridir. Fiyatlar istasyon, soket gücü ve üyelik koşullarına göre değişebilir."
            : "Bölgesel yayımlanan akaryakıt fiyatlarıdır. İstasyon pompa fiyatı garantisi değildir."
        }
      </p>
    `;

    const cityCode = cityIds[city];
    const districtId = districtSelect.value;
    const districtText = districtId
      ? (districtSelect.options[districtSelect.selectedIndex]?.textContent || "").trim()
      : "";
    const areaLabel = districtText ? `${city} / ${districtText}` : city;

    if (selectedCategory === "elektrik") {
      const stationParams = new URLSearchParams();
      stationParams.set("city", String(cityCode));
      if (districtId) {
        stationParams.set("district", String(districtId));
      }

      const stationResponse = await fetch(
        `${API_BASE}/api/charging-stations?${stationParams.toString()}`
      );
      const stationData = await stationResponse.json();

      if (!stationResponse.ok || !stationData.success) {
        throw new Error("Şarj istasyonları alınamadı.");
      }

      const stations = stationData.stations || [];
      updateBrandOptions(selectedCategory, [...cleanPrices, ...stations]);

      const stationHtml = stations.map((station, idx) => {
        const key = String(station.id ?? idx);
        const titleText = station.station_name || station.operator || "Şarj istasyonu";
        const gmapsUrl = (Number.isFinite(Number(station.latitude)) && Number.isFinite(Number(station.longitude)))
          ? `https://www.google.com/maps/search/?api=1&query=${Number(station.latitude)},${Number(station.longitude)}`
          : "";

        return `
          <div class="yr-card station-card" data-station-key="${escapeHtml(key)}">
            <div class="yr-card-top">
              <button type="button" class="station-focus-trigger" data-station-key="${escapeHtml(key)}">${escapeHtml(titleText)}</button>
              <span>${escapeHtml(areaLabel)}</span>
            </div>
            <h3>${escapeHtml(station.brand || station.operator)}</h3>
            <p>${escapeHtml(station.address || "Adres bilgisi bulunmuyor")}</p>
            <p>DC soket sayısı: ${escapeHtml(station.dc_socket_count || 0)} · DC güç: ${escapeHtml(station.dc_power_summary || "Belirtilmemiş")}</p>
            ${gmapsUrl ? `<p><a href="${gmapsUrl}" target="_blank" rel="noopener" onclick="event.stopPropagation();">Haritada Yol Tarifi Al</a></p>` : ""}
          </div>
        `;
      }).join("");

      results.insertAdjacentHTML("beforeend", `
        <div class="station-results">
          <h3>${escapeHtml(areaLabel)} Şarj İstasyonları (${stationData.count}) — İstasyon adına tıklayarak haritada odakla</h3>
          ${buildStationChipsHtml(stations, "operator")}
          <div id="chargingMap" class="yr-map"></div>
          <div id="stationCardsGrid" class="yr-grid">
            ${stationHtml || "<p>Bu ilçede istasyon bulunamadı.</p>"}
          </div>
        </div>
      `);

      const center = await resolveAreaCenter(city, districtText);
      initInteractiveMap(stations, center, (station, lat, lng) => {
        const div = document.createElement("div");
        const strong = document.createElement("strong");
        strong.textContent = station.station_name || station.operator || "Şarj istasyonu";
        const p1 = document.createElement("p");
        p1.style.margin = "4px 0";
        p1.textContent = `${station.brand || station.operator || ""} · ${station.dc_power_summary || ""}`;
        const p2 = document.createElement("p");
        p2.style.margin = "4px 0";
        p2.textContent = station.address || `${districtText || station.district} / ${station.city}`;
        const link = document.createElement("a");
        link.href = `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;
        link.target = "_blank";
        link.rel = "noopener";
        link.textContent = "Google Haritalar'da Yol Tarifi Al →";
        div.append(strong, p1, p2, link);
        return div;
      });
    } else {
      results.insertAdjacentHTML("beforeend", `
        <div class="station-results">
          <h3 id="fuelMapHeading">${escapeHtml(areaLabel)} ${escapeHtml(selectedCategory.toLocaleUpperCase("tr-TR"))} İstasyon Haritası</h3>
          <div id="fuelChipsSlot"></div>
          <div id="chargingMap" class="yr-map"></div>
          <div id="stationCardsGrid" class="yr-grid"></div>
        </div>
      `);

      const fuelParams = new URLSearchParams({ category: selectedCategory });
      if (cityCode) fuelParams.set("city", String(cityCode));
      if (districtId) {
        fuelParams.set("district", String(districtId));
        if (districtText) fuelParams.set("district_name", districtText);
      }
      if (brand) fuelParams.set("brand", brand);

      let fuelStations = [];
      try {
        const fRes = await fetch(`${API_BASE}/api/fuel-stations?${fuelParams.toString()}`);
        const fData = await fRes.json();
        if (fRes.ok && fData.success) fuelStations = fData.stations || [];
      } catch {}

      if (fuelStations.length < 4) {
        const fallback = getFallbackStations(city, districtText, selectedCategory, brand);
        const existingKeys = new Set(fuelStations.map(s => normKey(s.station_name || s.brand)));
        for (const fb of fallback) {
          const k = normKey(fb.station_name || fb.brand);
          if (!existingKeys.has(k)) {
            fuelStations.push(fb);
            existingKeys.add(k);
          }
        }
      }

      const mapHeading = document.getElementById("fuelMapHeading");
      const chipsSlot = document.getElementById("fuelChipsSlot");
      const cardsGrid = document.getElementById("stationCardsGrid");

      if (mapHeading) {
        mapHeading.textContent = fuelStations.length > 0
          ? `${areaLabel} Akaryakıt İstasyonları (${fuelStations.length}) — İstasyon adına tıklayarak haritada odakla`
          : `${areaLabel} ${selectedCategory.toLocaleUpperCase("tr-TR")} Bölge Haritası`;
      }

      if (chipsSlot && fuelStations.length > 0) {
        chipsSlot.innerHTML = buildStationChipsHtml(fuelStations, "brand");
      }

      if (cardsGrid && fuelStations.length > 0) {
        cardsGrid.innerHTML = fuelStations.map((station, idx) => {
          const key = String(station.id ?? idx);
          const matchedPrice = prices.find(
            p => p.brand && station.brand &&
              p.brand.toLocaleLowerCase("tr-TR").includes(station.brand.toLocaleLowerCase("tr-TR"))
          );
          const gmapsUrl = `https://www.google.com/maps/search/?api=1&query=${Number(station.latitude)},${Number(station.longitude)}`;

          return `
            <div class="yr-card station-card" data-station-key="${escapeHtml(key)}">
              <div class="yr-card-top">
                <button type="button" class="station-focus-trigger" data-station-key="${escapeHtml(key)}">${escapeHtml(station.station_name || station.brand)}</button>
                <span>${escapeHtml(areaLabel)}</span>
              </div>
              <h3>${escapeHtml(station.brand)} · ${escapeHtml(selectedCategory.toLocaleUpperCase("tr-TR"))}</h3>
              ${matchedPrice ? `<p><strong>Güncel Fiyat:</strong> ${Number(matchedPrice.price).toLocaleString("tr-TR", { minimumFractionDigits: 2 })} ₺/LT</p>` : ""}
              <p>${escapeHtml(station.address || `${areaLabel}`)}</p>
              <p><a href="${gmapsUrl}" target="_blank" rel="noopener" onclick="event.stopPropagation();">Haritada Yol Tarifi Al</a></p>
            </div>
          `;
        }).join("");
      }

      const center = await resolveAreaCenter(city, districtText);
      initInteractiveMap(fuelStations, center, (station, lat, lng) => {
        const matchedPrice = prices.find(
          p => p.brand && station.brand &&
            p.brand.toLocaleLowerCase("tr-TR").includes(station.brand.toLocaleLowerCase("tr-TR"))
        );
        const div = document.createElement("div");
        const strong = document.createElement("strong");
        strong.textContent = station.station_name || station.brand;
        const p1 = document.createElement("p");
        p1.style.margin = "4px 0";
        p1.textContent = `${station.brand} · ${selectedCategory.toLocaleUpperCase("tr-TR")}${
          matchedPrice ? ` · ${Number(matchedPrice.price).toLocaleString("tr-TR", { minimumFractionDigits: 2 })} ₺/LT` : ""
        }`;
        const p2 = document.createElement("p");
        p2.style.margin = "4px 0";
        p2.textContent = station.address || areaLabel;
        const link = document.createElement("a");
        link.href = `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;
        link.target = "_blank";
        link.rel = "noopener";
        link.textContent = "Google Haritalar'da Yol Tarifi Al →";
        div.append(strong, p1, p2, link);
        return div;
      });
    }
  } catch (error) {
    results.innerHTML = `
      <div class="empty-state">
        <span>⚠️</span>
        <h3>Fiyatlar alınamadı</h3>
        <p>${escapeHtml(error.message)}</p>
      </div>
    `;
  }
}

document.addEventListener("click", function (e) {
  const trigger = e.target.closest(".station-chip, .station-focus-trigger, .station-card");
  if (!trigger || e.target.closest("a")) return;
  const key = trigger.getAttribute("data-station-key");
  if (key) {
    focusStationOnMap(key);
  }
});

citySelect.addEventListener("change", async function () {
  const city = this.value;
  const cityCode = cityIds[city];

  districtSelect.innerHTML = '<option value="">İlçeler yükleniyor...</option>';
  districtSelect.disabled = true;

  if (!city || !cityCode) {
    districtSelect.innerHTML = '<option value="">Önce şehir seçiniz</option>';
    districtSelect.disabled = false;
    return;
  }

  fetchAndRenderPrices(false);

  try {
    const districts = await getChargingDistricts(cityCode);

    districtSelect.innerHTML = '<option value="">Tüm ilçeler</option>';

    districts.forEach(district => {
      const option = document.createElement("option");
      option.value = district.id;
      option.textContent = district.name;
      districtSelect.appendChild(option);
    });
  } catch (error) {
    districtSelect.innerHTML = '<option value="">İlçeler alınamadı</option>';
    console.error("İlçe yükleme hatası:", error);
  } finally {
    districtSelect.disabled = false;
  }
});

categoryCards.forEach(card => {
  card.addEventListener("click", function () {
    categoryCards.forEach(item => item.classList.remove("active"));
    this.classList.add("active");
    selectedCategory = this.dataset.category;
    updateBrandOptions(selectedCategory);

    const names = {
      benzin: "Benzin",
      motorin: "Motorin",
      lpg: "LPG",
      elektrik: "Hızlı Şarj"
    };

    const headingEl = document.querySelector("#karsilastir .section-heading h2");
    if (headingEl) {
      headingEl.textContent = `${names[selectedCategory]} fiyatlarını karşılaştır`;
    }

    if (citySelect.value) {
      fetchAndRenderPrices(false);
    } else {
      document.getElementById("priceResults").innerHTML = `
        <div class="empty-state">
          <span>📡</span>
          <h3>${names[selectedCategory]} fiyatlarını görmek için şehir seçiniz</h3>
          <p>Önce bir şehir seçip fiyatları karşılaştırınız.</p>
        </div>
      `;
    }
  });
});

searchButton.addEventListener("click", () => fetchAndRenderPrices(true));
brandSelect.addEventListener("change", () => {
  if (citySelect.value) fetchAndRenderPrices(false);
});
districtSelect.addEventListener("change", () => {
  if (citySelect.value) fetchAndRenderPrices(false);
});
sortSelect.addEventListener("change", () => {
  if (citySelect.value) fetchAndRenderPrices(false);
});

updateBrandOptions(selectedCategory);
loadCities();
