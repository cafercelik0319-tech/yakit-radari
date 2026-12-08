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

  const allAllowed = [...LIQUID_FUEL_BRANDS, ...LPG_ONLY_BRANDS, "Total", "TP", "Moil", "BP"].map(b =>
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
  try {
    const query = [districtText ? `${districtText} ilçesi` : "", city, "Türkiye"].filter(Boolean).join(" ");
    const params = new URLSearchParams({ q: query, limit: "3", lang: "default" });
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
  const entry = stationMarkersById.get(String(stationKey));
  if (!entry || !chargingMap) return;

  const mapEl = document.getElementById("chargingMap");
  if (mapEl) {
    mapEl.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  setTimeout(() => {
    chargingMap.invalidateSize();
    chargingMap.flyTo([entry.lat, entry.lng], 15, { duration: 0.7 });
    entry.marker.openPopup();
  }, 180);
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
    wrapper.innerHTML = `<div id="chargingMap" style="width:100%;height:440px;border-radius:14px;margin:16px 0;"></div>`;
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

      stationMarkersById.set(key, { marker, lat, lng });
      bounds.push([lat, lng]);
    });

    chargingMap.fitBounds(bounds, { padding: [30, 30], maxZoom: districtSelect.value ? 15 : 14 });
  } else {
    chargingMap.setView(fallbackCenter, districtSelect.value ? 13 : 10);
    L.circleMarker(fallbackCenter, { radius: 8 })
      .addTo(chargingMap)
      .bindPopup(`${escapeHtml(districtSelect.value ? `${districtSelect.options[districtSelect.selectedIndex]?.textContent || ""} / ${citySelect.value}` : citySelect.value)} bölge görünümü`)
      .openPopup();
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
      <div class="price-results-grid" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:16px;">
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
        const areaLabel = districtText ? `${districtText} / ${city}` : (station.district || city);
        const gmapsUrl = (Number.isFinite(Number(station.latitude)) && Number.isFinite(Number(station.longitude)))
          ? `https://www.google.com/maps/search/?api=1&query=${Number(station.latitude)},${Number(station.longitude)}`
          : "";

        return `
          <div class="price-card" data-station-key="${escapeHtml(key)}" style="cursor:pointer;">
            <div class="price-card-top">
              <strong class="station-focus-trigger" data-station-key="${escapeHtml(key)}" style="text-decoration:underline;cursor:pointer;">${escapeHtml(titleText)}</strong>
              <span>${escapeHtml(areaLabel)}</span>
            </div>
            <h3>${escapeHtml(station.brand || station.operator)}</h3>
            <p>${escapeHtml(station.address || "Adres bilgisi bulunmuyor")}</p>
            <p>DC soket sayısı: ${escapeHtml(station.dc_socket_count || 0)}</p>
            <p>DC güç: ${escapeHtml(station.dc_power_summary || "Belirtilmemiş")}</p>
            ${gmapsUrl ? `<p><a href="${gmapsUrl}" target="_blank" rel="noopener" onclick="event.stopPropagation();">Haritada Yol Tarifi Al</a></p>` : ""}
          </div>
        `;
      }).join("");

      results.insertAdjacentHTML("beforeend", `
        <div class="station-results">
          <h3>Şarj İstasyonları (${stationData.count}) — İstasyon adına tıklayarak haritada odakla</h3>
          <div
            id="chargingMap"
            style="width:100%; height:440px; border-radius:14px; margin:16px 0;"
          ></div>
          <div id="stationCardsGrid" class="price-results-grid" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:16px;">
            ${stationHtml || "<p>Bu ilçede istasyon bulunamadı.</p>"}
          </div>
        </div>
      `);

      const center = await resolveAreaCenter(city, districtText);
      initInteractiveMap(stations, center, (station) => {
        const div = document.createElement("div");
        const strong = document.createElement("strong");
        strong.textContent = station.station_name || station.operator || "Şarj istasyonu";
        const p1 = document.createElement("p");
        p1.textContent = `${station.brand || station.operator || ""} · ${station.dc_power_summary || ""}`;
        const p2 = document.createElement("p");
        p2.textContent = station.address || `${districtText || station.district} / ${station.city}`;
        div.append(strong, p1, p2);
        return div;
      });
    } else {
      results.insertAdjacentHTML("beforeend", `
        <div class="station-results">
          <h3 id="fuelMapHeading">Akaryakıt İstasyonları yükleniyor...</h3>
          <div
            id="chargingMap"
            style="width:100%; height:440px; border-radius:14px; margin:16px 0;"
          ></div>
          <div id="stationCardsGrid" class="price-results-grid" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:16px;"></div>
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

      const mapHeading = document.getElementById("fuelMapHeading");
      const cardsGrid = document.getElementById("stationCardsGrid");
      const areaLabel = districtText ? `${districtText} / ${city}` : city;

      if (mapHeading) {
        mapHeading.textContent = fuelStations.length > 0
          ? `${areaLabel} Akaryakıt İstasyonları (${fuelStations.length}) — İstasyon adına tıklayarak haritada odakla`
          : `${areaLabel} ${selectedCategory.toLocaleUpperCase("tr-TR")} Bölge Haritası`;
      }

      if (cardsGrid && fuelStations.length > 0) {
        cardsGrid.innerHTML = fuelStations.map((station, idx) => {
          const key = String(station.id ?? idx);
          const matchedPrice = prices.find(
            p => p.brand && station.brand &&
              p.brand.toLocaleLowerCase("tr-TR").includes(station.brand.toLocaleLowerCase("tr-TR"))
          );
          const gmapsUrl = `https://www.google.com/maps/search/?api=1&query=${Number(station.latitude)},${Number(station.longitude)}`;
          const stationDistrict = districtText || station.district || city;

          return `
            <div class="price-card" data-station-key="${escapeHtml(key)}" style="cursor:pointer;">
              <div class="price-card-top">
                <strong class="station-focus-trigger" data-station-key="${escapeHtml(key)}" style="text-decoration:underline;cursor:pointer;">${escapeHtml(station.station_name || station.brand)}</strong>
                <span>${escapeHtml(stationDistrict)}</span>
              </div>
              <h3>${escapeHtml(station.brand)} · ${escapeHtml(selectedCategory.toLocaleUpperCase("tr-TR"))}</h3>
              ${matchedPrice ? `<p><strong>Güncel Fiyat:</strong> ${Number(matchedPrice.price).toLocaleString("tr-TR", { minimumFractionDigits: 2 })} ₺/LT</p>` : ""}
              <p>${escapeHtml(station.address || `${stationDistrict} / ${city}`)}</p>
              <p><a href="${gmapsUrl}" target="_blank" rel="noopener" onclick="event.stopPropagation();">Haritada Yol Tarifi Al</a></p>
            </div>
          `;
        }).join("");
      }

      const center = await resolveAreaCenter(city, districtText);
      initInteractiveMap(fuelStations, center, (station) => {
        const matchedPrice = prices.find(
          p => p.brand && station.brand &&
            p.brand.toLocaleLowerCase("tr-TR").includes(station.brand.toLocaleLowerCase("tr-TR"))
        );
        const stationDistrict = districtText || station.district || city;
        const div = document.createElement("div");
        const strong = document.createElement("strong");
        strong.textContent = station.station_name || station.brand;
        const p1 = document.createElement("p");
        p1.textContent = `${station.brand} · ${selectedCategory.toLocaleUpperCase("tr-TR")}${
          matchedPrice ? ` · ${Number(matchedPrice.price).toLocaleString("tr-TR", { minimumFractionDigits: 2 })} ₺/LT` : ""
        }`;
        const p2 = document.createElement("p");
        p2.textContent = station.address || `${stationDistrict} / ${city}`;
        div.append(strong, p1, p2);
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
  const trigger = e.target.closest(".station-focus-trigger, [data-station-key]");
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
