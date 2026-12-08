const citySelect = document.getElementById("citySelect");
const districtSelect = document.getElementById("districtSelect");
const searchButton = document.getElementById("searchButton");
const categoryCards = document.querySelectorAll(".category-card");
const brandSelect = document.getElementById("brandSelect");
const sortSelect = document.getElementById("sortSelect");

let selectedCategory = "benzin";
let chargingMap = null;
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
    const query = [districtText, city, "Türkiye"].filter(Boolean).join(" ");
    const params = new URLSearchParams({ q: query, limit: "1", lang: "default" });
    const res = await fetch("https://photon.komoot.io/api/?" + params.toString());
    if (!res.ok) return [39.9334, 32.8597];
    const data = await res.json();
    const coords = data.features?.[0]?.geometry?.coordinates;
    if (Array.isArray(coords) && Number.isFinite(coords[1]) && Number.isFinite(coords[0])) {
      return [Number(coords[1]), Number(coords[0])];
    }
  } catch {}
  return [39.9334, 32.8597];
}

function renderChargingMap(stations) {
  if (chargingMap) {
    chargingMap.remove();
    chargingMap = null;
  }

  const mapElement = document.getElementById("chargingMap");
  if (!mapElement) return;

  const validStations = stations.filter(station => {
    const lat = Number(station.latitude);
    const lng = Number(station.longitude);

    return (
      Number.isFinite(lat) &&
      Number.isFinite(lng) &&
      lat >= -90 && lat <= 90 &&
      lng >= -180 && lng <= 180 &&
      station.latitude !== null &&
      station.longitude !== null &&
      station.latitude !== "" &&
      station.longitude !== ""
    );
  });

  if (validStations.length > 0 && window.L) {
    chargingMap = L.map("chargingMap");

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap katkıda bulunanlar"
    }).addTo(chargingMap);

    const bounds = [];

    validStations.forEach(station => {
      const lat = Number(station.latitude);
      const lng = Number(station.longitude);

      const marker = L.marker([lat, lng]).addTo(chargingMap);

      const popup = document.createElement("div");
      const title = document.createElement("strong");
      title.textContent = station.station_name || station.operator || "Şarj istasyonu";

      const brand = document.createElement("p");
      brand.textContent = station.brand || station.operator || "";

      const power = document.createElement("p");
      power.textContent = "DC güç: " + (station.dc_power_summary || "Belirtilmemiş");

      popup.append(title, brand, power);
      marker.bindPopup(popup);

      bounds.push([lat, lng]);
    });

    chargingMap.fitBounds(bounds, { padding: [30, 30] });
    setTimeout(() => chargingMap.invalidateSize(), 100);
  } else {
    mapElement.innerHTML =
      '<p style="padding:20px;">Bu istasyonlar için harita koordinatı bulunamadı.</p>';
  }
}

function renderFuelMap(stations, fallbackCenter, category, activePrices = []) {
  if (chargingMap) {
    chargingMap.remove();
    chargingMap = null;
  }

  const mapElement = document.getElementById("chargingMap");
  if (!mapElement || !window.L) return;

  chargingMap = L.map("chargingMap");
  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    attribution: "&copy; OpenStreetMap katkıda bulunanlar"
  }).addTo(chargingMap);

  const validStations = stations.filter(s =>
    s.latitude !== null && s.longitude !== null &&
    Number.isFinite(Number(s.latitude)) && Number.isFinite(Number(s.longitude))
  );

  if (validStations.length > 0) {
    const bounds = [];
    validStations.forEach(station => {
      const lat = Number(station.latitude);
      const lng = Number(station.longitude);
      const matchedPrice = activePrices.find(
        p => p.brand && station.brand &&
          p.brand.toLocaleLowerCase("tr-TR").includes(station.brand.toLocaleLowerCase("tr-TR"))
      );

      const popup = document.createElement("div");
      const title = document.createElement("strong");
      title.textContent = station.station_name || station.brand;

      const info = document.createElement("p");
      info.textContent = `${station.brand} · ${category.toLocaleUpperCase("tr-TR")}${
        matchedPrice ? ` · ${Number(matchedPrice.price).toLocaleString("tr-TR", { minimumFractionDigits: 2 })} ₺/LT` : ""
      }`;

      const addr = document.createElement("p");
      addr.textContent = station.address || `${station.district} / ${station.city}`;

      popup.append(title, info, addr);
      L.marker([lat, lng]).addTo(chargingMap).bindPopup(popup);
      bounds.push([lat, lng]);
    });
    chargingMap.fitBounds(bounds, { padding: [30, 30] });
  } else {
    chargingMap.setView(fallbackCenter, districtSelect.value ? 12 : 10);
    const sorted = [...activePrices].sort((a, b) => Number(a.price) - Number(b.price));
    const best = sorted[0];

    const popup = document.createElement("div");
    const title = document.createElement("strong");
    title.textContent = districtSelect.value
      ? `${citySelect.value} / ${districtSelect.options[districtSelect.selectedIndex]?.textContent || ""}`
      : `${citySelect.value} Geneli`;

    const summary = document.createElement("p");
    summary.textContent = best
      ? `En düşük ${category.toLocaleUpperCase("tr-TR")}: ${best.brand} — ${Number(best.price).toLocaleString("tr-TR", { minimumFractionDigits: 2 })} ₺/LT`
      : `${category.toLocaleUpperCase("tr-TR")} bölge görünümü`;

    popup.append(title, summary);
    L.marker(fallbackCenter).addTo(chargingMap).bindPopup(popup).openPopup();
  }

  setTimeout(() => chargingMap.invalidateSize(), 100);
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
      <div class="price-results-grid">
        ${prices.map(item => `
          <div class="price-card">
            <div class="price-card-top">
              <strong>${item.brand}</strong>
              <span>${item.region}</span>
            </div>
            <h3>${item.category === "elektrik" ? "HIZLI ŞARJ (DC)" : item.category.toLocaleUpperCase("tr-TR")}</h3>
            <div class="price-value">
              ${item.display_price || Number(item.price).toLocaleString("tr-TR", {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2
              })}
              <small>₺ / ${(item.unit || "TL/LT").replace("TL/", "")}</small>
            </div>
            <p>${item.city} · KDV dahil</p>
            ${item.tariff_date ? `<small>Tarife tarihi: ${item.tariff_date}</small>` : ""}
          </div>
        `).join("")}
      </div>
      <p class="source-note">
        Kaynak: ${data.source} · ${
          selectedCategory === "elektrik"
            ? "Halka açık DC şarj operatörlerinin tarifeleridir. Fiyatlar istasyon, soket gücü ve üyelik koşullarına göre değişebilir."
            : "Bölgesel yayımlanan akaryakıt fiyatlarıdır. İstasyon pompa fiyatı garantisi değildir."
        }
      </p>
    `;

    if (selectedCategory === "elektrik") {
      const cityCode = cityIds[city];
      const districtId = districtSelect.value;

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

      updateBrandOptions(selectedCategory, [...cleanPrices, ...(stationData.stations || [])]);

      const stationHtml = stationData.stations.map(station => `
        <div class="price-card">
          <div class="price-card-top">
            <strong>${station.station_name || station.operator}</strong>
            <span>${station.district}</span>
          </div>
          <h3>${station.brand || station.operator}</h3>
          <p>${station.address || "Adres bilgisi bulunmuyor"}</p>
          <p>DC soket sayısı: ${station.dc_socket_count || 0}</p>
          <p>DC güç: ${station.dc_power_summary || "Belirtilmemiş"}</p>
        </div>
      `).join("");

      results.insertAdjacentHTML("beforeend", `
        <div class="station-results">
          <h3>Şarj İstasyonları (${stationData.count})</h3>
          <div
            id="chargingMap"
            style="width:100%; height:420px; border-radius:14px; margin:16px 0;"
          ></div>
          <div class="price-results-grid">
            ${stationHtml || "<p>Bu ilçede istasyon bulunamadı.</p>"}
          </div>
        </div>
      `);

      renderChargingMap(stationData.stations);
    } else {
      const cityCode = cityIds[city];
      const districtId = districtSelect.value;
      const districtText = districtId
        ? districtSelect.options[districtSelect.selectedIndex]?.textContent || ""
        : "";

      results.insertAdjacentHTML("beforeend", `
        <div class="station-results">
          <h3 id="fuelMapHeading">Akaryakıt İstasyonları yükleniyor...</h3>
          <div
            id="chargingMap"
            style="width:100%; height:420px; border-radius:14px; margin:16px 0;"
          ></div>
        </div>
      `);

      const fuelParams = new URLSearchParams({ category: selectedCategory });
      if (cityCode) fuelParams.set("city", String(cityCode));
      if (districtId) fuelParams.set("district", String(districtId));
      if (brand) fuelParams.set("brand", brand);

      let fuelStations = [];
      try {
        const fRes = await fetch(`${API_BASE}/api/fuel-stations?${fuelParams.toString()}`);
        const fData = await fRes.json();
        if (fRes.ok && fData.success) fuelStations = fData.stations || [];
      } catch {}

      const mapHeading = document.getElementById("fuelMapHeading");
      if (mapHeading) {
        mapHeading.textContent = fuelStations.length > 0
          ? `Akaryakıt İstasyonları (${fuelStations.length})`
          : `${selectedCategory.toLocaleUpperCase("tr-TR")} Bölge Haritası`;
      }

      const center = await resolveAreaCenter(city, districtText);
      renderFuelMap(fuelStations, center, selectedCategory, prices);
    }
  } catch (error) {
    results.innerHTML = `
      <div class="empty-state">
        <span>⚠️</span>
        <h3>Fiyatlar alınamadı</h3>
        <p>${error.message}</p>
      </div>
    `;
  }
}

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
