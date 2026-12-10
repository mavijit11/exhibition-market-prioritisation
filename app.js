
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

  if (!rows.length) throw new Error("The published CSV is empty.");

  const headers = rows.shift().map(
    h => h.trim().replace(/^\uFEFF/, "")
  );

  return rows.map(cells =>
    Object.fromEntries(
      headers.map((header, i) => [header, (cells[i] ?? "").trim()])
    )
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

// Independently determine the FX decision for each currency.
function evaluateFX(fxRecord) {
  if (!fxRecord) return "Missing FX data — review";

  const currency = fxRecord.currency;
  if (currency === "EUR") return "EUR baseline";

  const rate = numberValue(fxRecord.EUR_per_local_currency);
  const threshold = numberValue(
    fxRecord.historical_10th_percentile_EUR_per_local
  );
  const age = numberValue(fxRecord.rate_age_days);

  if (
    rate === null || threshold === null || age === null ||
    rate <= 0 || threshold <= 0 || age < 0
  ) {
    return "Invalid FX data — review";
  }

  if (age > 5) return "Stale FX data — review";

  if (rate < threshold) {
    return "Exceptional depreciation — review";
  }

  return "Within historical range";
}

// Apply the decision policy independently to all market records.
function evaluateDecisions(markets, fxRecords) {
  const fxByCurrency = new Map(
    fxRecords.map(record => [record.currency, record])
  );

  const evaluated = markets.map(market => {
    const currency = market.currency;
    const fxRecord = fxByCurrency.get(currency);
    const calculatedFXStatus = evaluateFX(fxRecord);

    const held = ![
      "Within historical range",
      "EUR baseline"
    ].includes(calculatedFXStatus);

    if (market.priority_score === null) {
      throw new Error(
        `Missing priority score: ${market.reporter} — ${market.Industry_Cluster}`
      );
    }

    return {
      ...market,
      calculated_fx_status: calculatedFXStatus,
      calculated_decision_status: held
        ? "Hold for human review"
        : "Eligible",
      calculated_campaign_action: held ? "Hold for human review" : "Reserve",
      calculated_eligible_rank: null
    };
  });

  const eligible = evaluated
    .filter(m => m.calculated_decision_status === "Eligible")
    .sort((a, b) =>
      b.priority_score - a.priority_score ||
      a.reporter.localeCompare(b.reporter) ||
      a.Industry_Cluster.localeCompare(b.Industry_Cluster)
    );

  eligible.forEach((market, index) => {
    market.calculated_eligible_rank = index + 1;

    if (index < 3) {
      market.calculated_campaign_action =
        `Priority ${index + 1} — Campaign`;
    }
  });

  const shortlist = eligible.slice(0, 3);

  const held = evaluated.filter(
    m => m.calculated_decision_status !== "Eligible"
  );

  return {
    markets: evaluated,
    eligible,
    held,
    shortlist
  };
}

function compareResults(evaluated, fxRecords) {
  const fxChecks = fxRecords.map(record => {
    const calculated = evaluateFX(record);

    return {
      currency: record.currency,
      published_status: record.fx_status,
      calculated_status: calculated,
      match: record.fx_status === calculated
    };
  });

  const decisionChecks = evaluated.markets.map(market => ({
    market: `${market.reporter} — ${market.Industry_Cluster}`,
    published_status: market.decision_status,
    calculated_status: market.calculated_decision_status,
    status_match:
      market.decision_status === market.calculated_decision_status,
    published_rank: numberValue(market.eligible_rank),
    calculated_rank: market.calculated_eligible_rank,
    rank_match:
      numberValue(market.eligible_rank) === market.calculated_eligible_rank
  }));

  return {
    fxChecks,
    decisionChecks,
    fxMismatches: fxChecks.filter(x => !x.match).length,
    decisionMismatches: decisionChecks.filter(x => !x.status_match).length,
    rankMismatches: decisionChecks.filter(x => !x.rank_match).length,
    campaignCount: evaluated.shortlist.length,
    eligibleCount: evaluated.eligible.length,
    heldCount: evaluated.held.length,
    allChecksPassed:
      fxChecks.every(x => x.match) &&
      decisionChecks.every(x => x.status_match && x.rank_match) &&
      evaluated.shortlist.length === 3
  };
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

  const rawMarkets = parseCSV(marketCSV);
  const rawFX = parseCSV(fxCSV);

  if (rawMarkets.length !== 112) {
    throw new Error(`Expected 112 markets, received ${rawMarkets.length}.`);
  }

  if (rawFX.length !== 7) {
    throw new Error(`Expected 7 FX records, received ${rawFX.length}.`);
  }

  const requiredMarketFields = [
    "reporter",
    "Industry_Cluster",
    "exports_2024_eur",
    "priority_score",
    "currency",
    "decision_status",
    "eligible_rank"
  ];

  const missingFields = requiredMarketFields.filter(
    field => !Object.hasOwn(rawMarkets[0], field)
  );

  if (missingFields.length) {
    throw new Error("Missing market columns: " + missingFields.join(", "));
  }

  const markets = rawMarkets.map(m => ({
    ...m,
    exports_2024_eur: numberValue(m.exports_2024_eur),
    previous_period_mean_eur: numberValue(m.previous_period_mean_eur),
    recent_period_mean_eur: numberValue(m.recent_period_mean_eur),
    priority_score: numberValue(m.priority_score),
    recent_growth_pct: numberValue(m["recent_growth_pct (%)"]),
    destinations_2024: numberValue(m.destinations_2024),
    eligible_rank: numberValue(m.eligible_rank)
  }));

  const fx = rawFX.map(record => ({
    ...record,
    local_currency_per_eur: numberValue(record.local_currency_per_eur),
    EUR_per_local_currency: numberValue(record.EUR_per_local_currency),
    historical_10th_percentile_EUR_per_local: numberValue(
      record.historical_10th_percentile_EUR_per_local
    ),
    rate_age_days: numberValue(record.rate_age_days)
  }));

  const evaluated = evaluateDecisions(markets, fx);
  const validation = compareResults(evaluated, fx);

  return {
    markets,
    fx,
    evaluated: evaluated.markets,
    eligible: evaluated.eligible,
    held: evaluated.held,
    shortlist: evaluated.shortlist,
    validation,
    loadedAt: new Date().toISOString()
  };
}

window.loadPublishedData = loadPublishedData;
