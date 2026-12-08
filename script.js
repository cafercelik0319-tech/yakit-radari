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
  "Best Oil", "Ecojet", "Erpet", "Memoil", "Euroil", "Petline", "BP"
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

function escapeHtml(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function isRealFuelBrand(name) {
  const n = String(name || "")
    .toLocaleLowerCase("tr-TR")
    .replace(/ı/g, "i")
    .replace(/ş/g, "s")
    .replace(/ğ/g, "g")
    .replace(/ü/g, "u")
    .replace(/ö/g, "o")
    .replace(/ç/g, "c")
    .trim();

  if (!n || n.length > 30) return false;
  if (/\b(turizm|faktoring|finans|holding|bank|yatirim|sigorta|insaat|gida|tekstil|enerji|menkul)\b/.test(n)) {
    return false;
  }

  const allAllowed = [...LIQUID_FUEL_BRANDS, ...LPG_ONLY_BRANDS, "Total", "TP", "Moil"].map(b =>
    b.toLocaleLowerCase("tr-TR")
      .replace(/ı/g, "i")
      .replace(/ş/g, "s")
      .replace(/ğ/g, "g")
      .replace(/ü/g, "u")
      .replace(/ö/g, "o")
      .replace(/ç/g, "c")
  );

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

async function fetchJsonWithCache(url, ttlMs = 10 * 60 * 1000) {
  const cacheKey = "yr_cache:" + url;
  try {
    const cachedRaw = sessionStorage.getItem(cacheKey);
    if (cachedRaw) {
      const cached = JSON.parse(cachedRaw);
      if (cached && Date.now() - cached.time < ttlMs) {
        return cached.data;
      }
    }
  } catch {}

  const res = await fetch(url);
  const data = await res.json();
  if (!res.ok || !data.success) {
    throw new Error(data.error || "Veri alınamadı.");
  }

  try {
    sessionStorage.setItem(cacheKey, JSON.stringify({ time: Date.now(), data }));
  } catch {}

  return data;
}

async function loadCities() {
  citySelect.disabled = true;
  citySelect.innerHTML = '<option value="">Şehirler yükleniyor...</option>';

  try {
    const data = await fetchJsonWithCache(`${API_BASE}/api/cities`, 24 * 60 * 60 * 1000);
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
  const data = await fetchJsonWithCache(`${API_BASE}/api/districts?city=${cityId}`, 24 * 60 * 60 * 1000);
  return data.districts;
}

async function resolveAreaCenter(city, districtText) {
  try {
    const query = [districtText, city, "Türkiye"].filter(Boolean).join(" ");
    const params = new URLSearchParams({ q: query, limit: "2", lang: "default" });
    const res = await fetch("https://photon.komoot.io/api/?" + params.toString());
    if (!res.ok) return [39.9334, 32.8597];
    const data = await res.json();
    for (const feat of (data.features || [])) {
      const coords = feat.geometry?.coordinates;
      const code = String(feat.properties?.countrycode || "").toLowerCase();
      if (Array.isArray(coords) && (!code || code === "tr")) {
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

function focusStationOnMap(stationKey) {
  const key = String(stationKey);
  const entry = stationMarkersById.get(key);
  if (!entry || !chargingMap) return;

  document.querySelectorAll(".station-chip-btn").forEach(btn => {
    const active = btn.getAttribute("data-station-key") === key;
    btn.style.background = active ? "#111827" : "#f3f4f6";
    btn.style.color = active ? "#ffffff" : "#111827";
    btn.style.borderColor = active ? "#111827" : "#d1d5db";
  });

  chargingMap.invalidateSize();
  chargingMap.flyTo([entry.lat, entry.lng], 15, { duration: 0.65 });
  entry.marker.openPopup();
}

function renderStationSelectorBar(stations) {
  const bar = document.getElementById("stationSelectorBar");
  if (!bar) return;

  const clickableStations = stations.filter(s =>
    Number.isFinite(Number(s.latitude)) && Number.isFinite(Number(s.longitude))
  );

  if (clickableStations.length === 0) {
    bar.innerHTML = "";
    return;
  }

  const chips = clickableStations.slice(0, 60).map((station, idx) => {
    const key = String(station.id ?? idx);
    const label = station.station_name || station.brand || station.operator || "İstasyon";
    const districtLabel = station.district ? ` · ${station.district}` : "";
    return `
      <button
        type="button"
        class="station-chip-btn"
        data-station-key="${escapeHtml(key)}"
        style="padding:7px 12px;border-radius:999px;border:1px solid #d1d5db;background:#f3f4f6;color:#111827;font-size:13px;cursor:pointer;transition:all .15s ease;"
      >
        ${escapeHtml(label)}${escapeHtml(districtLabel)}
      </button>
    `;
  }).join("");

  bar.innerHTML = `
    <div style="margin:10px 0 12px;">
      <div style="font-size:13px;font-weight:600;margin-bottom:8px;">
        Haritada odaklamak için istasyona tıkla (${clickableStations.length} istasyon):
      </div>
      <div style="display:flex;flex-wrap:wrap;gap:8px;max-height:110px;overflow-y:auto;padding:4px 0;">
        ${chips}
      </div>
    </div>
  `;
}

function initInteractiveMap(stations, fallbackCenter, popupBuilder) {
  if (chargingMap) {
    chargingMap.remove();
    chargingMap = null;
  }
  stationMarkersById.clear();

  const mapElement = document.getElementById("chargingMap");
  if (!mapElement || !window.L) return;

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

    chargingMap.fitBounds(bounds, { padding: [30, 30], maxZoom: 14 });
  } else {
    chargingMap.setView(fallbackCenter, districtSelect.value ? 12 : 10);
    L.circleMarker(fallbackCenter, { radius: 8 })
      .addTo(chargingMap)
      .bindPopup(`${escapeHtml(citySelect.value)} bölge görünümü`)
      .openPopup();
  }

  renderStationSelectorBar(validStations);
  setTimeout(() => chargingMap.invalidateSize(), 120);
}

async function fetchAndRenderPrices(shouldScroll = false) {
  const city = citySelect.value;
  const district = districtSelect.value;
  const brand = brandSelect.value;

  if (!city) {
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
      <h3>Fiyatlar ve harita yükleniyor...</h3>
      <p>Güncel veriler hazırlanıyor.</p>
    </div>
  `;

  try {
    const params = new URLSearchParams({
      city: city,
      category: selectedCategory
    });
    if (district) params.set("district", district);
    if (brand) params.set("brand", brand);

    const data = await fetchJsonWithCache(`${API_BASE}/api/prices?${params.toString()}`);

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
          <p>${escapeHtml(data.message || "Bu seçim için doğrulanmış fiyat kaynağı bağlı değil.")}</p>
        </div>
      `;
      return;
    }

    updateBrandOptions(selectedCategory, cleanPrices);

    const prices = [...cleanPrices].sort((a, b) =>
      sortSelect.value === "desc" ? Number(b.price) - Number(a.price) : Number(a.price) - Number(b.price)
    );

    results.innerHTML = `
      <div class="price-results-grid">
        ${prices.map(item => `
          <div class="price-card">
            <div class="price-card-top">
              <strong>${escapeHtml(item.brand)}</strong>
              <span>${escapeHtml(item.region)}</span>
            </div>
            <h3>${item.category === "elektrik" ? "HIZLI ŞARJ (DC)" : escapeHtml(item.category.toLocaleUpperCase("tr-TR"))}</h3>
            <div class="price-value">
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
            ? "Halka açık DC şarj operatörlerinin tarifeleridir."
            : "Bölgesel yayımlanan akaryakıt fiyatlarıdır. İstasyon pompa fiyatı garantisi değildir."
        }
      </p>
    `;

    const cityCode = cityIds[city];
    const districtId = districtSelect.value;
    const districtText = districtId
      ? districtSelect.options[districtSelect.selectedIndex]?.textContent || ""
      : "";

    if (selectedCategory === "elektrik") {
      const stationParams = new URLSearchParams({ city: String(cityCode) });
      if (districtId) stationParams.set("district", String(districtId));

      const stationData = await fetchJsonWithCache(
        `${API_BASE}/api/charging-stations?${stationParams.toString()}`
      );
      const stations = stationData.stations || [];
      updateBrandOptions(selectedCategory, [...cleanPrices, ...stations]);

      results.insertAdjacentHTML("beforeend", `
        <div class="station-results">
          <h3>Şarj İstasyonları Haritası (${stations.length})</h3>
          <div id="stationSelectorBar"></div>
          <div id="chargingMap" style="width:100%; height:460px; border-radius:14px; margin:12px 0;"></div>
        </div>
      `);

      const center = await resolveAreaCenter(city, districtText);
      initInteractiveMap(stations, center, (station) => {
        const gmapsUrl = (Number.isFinite(Number(station.latitude)) && Number.isFinite(Number(station.longitude)))
          ? `https://www.google.com/maps/search/?api=1&query=${Number(station.latitude)},${Number(station.longitude)}`
          : "";
        const div = document.createElement("div");
        const strong = document.createElement("strong");
        strong.textContent = station.station_name || station.operator || "Şarj istasyonu";
        const p1 = document.createElement("p");
        p1.textContent = `${station.brand || station.operator || ""} · ${station.dc_power_summary || ""}`;
        const p2 = document.createElement("p");
        p2.textContent = station.address || `${station.district} / ${station.city}`;
        div.append(strong, p1, p2);
        if (gmapsUrl) {
          const link = document.createElement("a");
          link.href = gmapsUrl;
          link.target = "_blank";
          link.rel = "noopener";
          link.textContent = "Yol Tarifi Al";
          div.appendChild(link);
        }
        return div;
      });
    } else {
      results.insertAdjacentHTML("beforeend", `
        <div class="station-results">
          <h3 id="fuelMapHeading">Akaryakıt İstasyonları Haritası yükleniyor...</h3>
          <div id="stationSelectorBar"></div>
          <div id="chargingMap" style="width:100%; height:460px; border-radius:14px; margin:12px 0;"></div>
        </div>
      `);

      const fuelParams = new URLSearchParams({ category: selectedCategory });
      if (cityCode) fuelParams.set("city", String(cityCode));
      if (districtId) {
        fuelParams.set("district", String(districtId));
        if (districtText) fuelParams.set("district_name", districtText.trim());
      }
      if (brand) fuelParams.set("brand", brand);

      let fuelStations = [];
      try {
        const fData = await fetchJsonWithCache(`${API_BASE}/api/fuel-stations?${fuelParams.toString()}`);
        fuelStations = fData.stations || [];
      } catch {}

      const mapHeading = document.getElementById("fuelMapHeading");
      if (mapHeading) {
        mapHeading.textContent = fuelStations.length > 0
          ? `Akaryakıt İstasyonları Haritası (${fuelStations.length} istasyon)`
          : `${selectedCategory.toLocaleUpperCase("tr-TR")} Bölge Haritası`;
      }

      const center = await resolveAreaCenter(city, districtText);
      initInteractiveMap(fuelStations, center, (station) => {
        const matchedPrice = prices.find(
          p => p.brand && station.brand &&
            p.brand.toLocaleLowerCase("tr-TR").includes(station.brand.toLocaleLowerCase("tr-TR"))
        );
        const gmapsUrl = `https://www.google.com/maps/search/?api=1&query=${Number(station.latitude)},${Number(station.longitude)}`;
        const div = document.createElement("div");
        const strong = document.createElement("strong");
        strong.textContent = station.station_name || station.brand;
        const p1 = document.createElement("p");
        p1.textContent = `${station.brand} · ${selectedCategory.toLocaleUpperCase("tr-TR")}${
          matchedPrice ? ` · ${Number(matchedPrice.price).toLocaleString("tr-TR", { minimumFractionDigits: 2 })} ₺/LT` : ""
        }`;
        const p2 = document.createElement("p");
        p2.textContent = station.address || `${station.district || city} / ${city}`;
        const link = document.createElement("a");
        link.href = gmapsUrl;
        link.target = "_blank";
        link.rel = "noopener";
        link.textContent = "Yol Tarifi Al";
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
  const chip = e.target.closest(".station-chip-btn");
  if (!chip) return;
  const key = chip.getAttribute("data-station-key");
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

  fetchAndRenderPrices(false);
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
          <p>Bir şehir seçtiğinizde fiyatlar ve harita otomatik gelir.</p>
        </div>
      `;
    }
  });
});

searchButton.addEventListener("click", () => {
  if (!citySelect.value) {
    alert("Lütfen önce bir şehir seçiniz.");
    return;
  }
  fetchAndRenderPrices(true);
});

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
