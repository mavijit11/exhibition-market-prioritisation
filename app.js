
const DATA_URLS = {
  markets: "https://docs.google.com/spreadsheets/d/e/2PACX-1vRCVF7MaS6Xx-rljgd4XhLTCmdhwXVmsexBCjDg0m3SDIptwQ7pXc_X9TJlL8nRTEPiKqJdz-rKfmym/pub?gid=0&single=true&output=csv",
  fx: "https://docs.google.com/spreadsheets/d/e/2PACX-1vRCVF7MaS6Xx-rljgd4XhLTCmdhwXVmsexBCjDg0m3SDIptwQ7pXc_X9TJlL8nRTEPiKqJdz-rKfmym/pub?gid=1515558211&single=true&output=csv"
};

function parseCSV(text) {
  const rows = [];
  let row = [];
  let value = "";
  let quoted = false;

  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    const next = text[i + 1];

    if (char === '"' && quoted && next === '"') {
      value += '"';
      i++;
    } else if (char === '"') {
      quoted = !quoted;
    } else if (char === "," && !quoted) {
      row.push(value);
      value = "";
    } else if ((char === "\n" || char === "\r") && !quoted) {
      if (char === "\r" && next === "\n") i++;
      row.push(value);
      if (row.some(cell => cell.trim() !== "")) rows.push(row);
      row = [];
      value = "";
    } else {
      value += char;
    }
  }

  row.push(value);
  if (row.some(cell => cell.trim() !== "")) rows.push(row);

  const headers = rows.shift().map(h => h.trim().replace(/^\uFEFF/, ""));

  return rows.map(cells =>
    Object.fromEntries(headers.map((header, i) => [header, (cells[i] ?? "").trim()]))
  );
}

function numberValue(value) {
  if (value === null || value === undefined || String(value).trim() === "") {
    return null;
  }

  const cleaned = String(value).replace(/[€$£%,\s]/g, "");
  const parsed = Number(cleaned);

  return Number.isFinite(parsed) ? parsed : null;
}

async function loadPublishedData() {
  const [marketResponse, fxResponse] = await Promise.all([
    fetch(DATA_URLS.markets, { cache: "no-store" }),
    fetch(DATA_URLS.fx, { cache: "no-store" })
  ]);

  if (!marketResponse.ok || !fxResponse.ok) {
    throw new Error("Unable to retrieve one or more published Google Sheets.");
  }

  const [marketCSV, fxCSV] = await Promise.all([
    marketResponse.text(),
    fxResponse.text()
  ]);

  const markets = parseCSV(marketCSV);
  const fx = parseCSV(fxCSV);

  if (markets.length !== 112) {
    throw new Error(`Expected 112 markets, received ${markets.length}.`);
  }

  const requiredMarketFields = [
    "reporter",
    "Industry_Cluster",
    "exports_2024_eur",
    "priority_score",
    "decision_status",
    "campaign_action",
    "eligible_rank"
  ];

  const missingFields = requiredMarketFields.filter(
    field => !Object.hasOwn(markets[0], field)
  );

  if (missingFields.length) {
    throw new Error("Missing market columns: " + missingFields.join(", "));
  }

  return {
    markets: markets.map(m => ({
      ...m,
      exports_2024_eur: numberValue(m.exports_2024_eur),
      priority_score: numberValue(m.priority_score),
      recent_growth_pct: numberValue(m["recent_growth_pct (%)"]),
      destinations_2024: numberValue(m.destinations_2024),
      eligible_rank: numberValue(m.eligible_rank)
    })),
    fx,
    loadedAt: new Date().toISOString()
  };
}

window.loadPublishedData = loadPublishedData;
