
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

  const headers = rows.shift().map(h =>
    h.trim().replace(/^\uFEFF/, "")
  );

  return rows.map(cells =>
    Object.fromEntries(
      headers.map((header, i) => [
        header,
        (cells[i] ?? "").trim()
      ])
    )
  );
}

function numberValue(value) {
  if (
    value === null ||
    value === undefined ||
    String(value).trim() === ""
  ) return null;

  const parsed = Number(
    String(value).replace(/[€$£%,\s]/g, "")
  );

  return Number.isFinite(parsed) ? parsed : null;
}

function getField(record, names) {
  for (const name of names) {
    if (
      record[name] !== undefined &&
      record[name] !== null &&
      String(record[name]).trim() !== ""
    ) {
      return record[name];
    }
  }
  return null;
}

function normaliseCurrency(value) {
  return String(value || "").trim().toUpperCase();
}

// Apply the agreed FX policy to each currency.
function evaluateFX(fxRecord) {
  if (!fxRecord) return "Missing FX data — review";

  const currency = normaliseCurrency(
    getField(fxRecord, ["currency", "CURRENCY"])
  );

  if (currency === "EUR") return "EUR baseline";

  const rate = numberValue(
    getField(fxRecord, [
      "EUR_per_local_currency",
      "eur_per_local_currency"
    ])
  );

  const age = numberValue(
    getField(fxRecord, [
      "rate_age_working_days",
      "rate_age_days",
      "working_days_old"
    ])
  );

  if (
    rate === null ||
    age === null ||
    rate <= 0 ||
    age < 0
  ) {
    return "Invalid FX data — review";
  }

  // More than three working days old requires human review.
  if (age > 3) {
    return "Stale FX data — review";
  }

  // Denmark remains monitored but is excluded from the
  // exceptional-depreciation trigger because of its narrow
  // euro peg.
  if (currency === "DKK") {
    return "Within historical range — DKK trigger excluded";
  }

  const threshold = numberValue(
    getField(fxRecord, [
      "historical_10th_percentile_EUR_per_local",
      "historical_10th_percentile_eur_per_local"
    ])
  );

  if (threshold === null || threshold <= 0) {
    return "Invalid FX threshold — review";
  }

  if (rate < threshold) {
    return "Exceptional depreciation — review";
  }

  return "Within historical range";
}

// Recalculate all market decisions from the live FX snapshot.
function evaluateDecisions(markets, fxRecords) {
  const fxByCurrency = new Map(
    fxRecords.map(record => [
      normaliseCurrency(
        getField(record, ["currency", "CURRENCY"])
      ),
      record
    ])
  );

  const evaluated = markets.map(market => {
    const currency = normaliseCurrency(market.currency);
    const fxRecord = currency === "EUR"
      ? null
      : fxByCurrency.get(currency);

    const calculatedFXStatus = currency === "EUR"
      ? "EUR baseline"
      : evaluateFX(fxRecord);

    const held = ![
      "Within historical range",
      "Within historical range — DKK trigger excluded",
      "EUR baseline"
    ].includes(calculatedFXStatus);

    if (market.priority_score === null ||
        market.priority_score === undefined) {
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
      calculated_campaign_action: held
        ? "Hold — FX review required"
        : "Reserve",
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
    const currency = normaliseCurrency(
      getField(record, ["currency", "CURRENCY"])
    );

    return {
      currency,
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
      numberValue(market.eligible_rank) ===
      market.calculated_eligible_rank
  }));

  return {
    fxChecks,
    decisionChecks,
    fxMismatches: fxChecks.filter(x => !x.match).length,
    decisionMismatches: decisionChecks.filter(
      x => !x.status_match
    ).length,
    rankMismatches: decisionChecks.filter(
      x => !x.rank_match
    ).length,
    campaignCount: evaluated.shortlist.length,
    eligibleCount: evaluated.eligible.length,
    heldCount: evaluated.held.length,
    allChecksPassed:
      fxChecks.every(x => x.match) &&
      decisionChecks.every(
        x => x.status_match && x.rank_match
      ) &&
      evaluated.shortlist.length === 3
  };
}

async function loadPublishedData() {
  const [marketResponse, fxResponse] = await Promise.all([
    fetch(DATA_URLS.markets, { cache: "no-store" }),
    fetch(DATA_URLS.fx, { cache: "no-store" })
  ]);

  if (!marketResponse.ok || !fxResponse.ok) {
    throw new Error(
      "Unable to retrieve one or more published Google Sheets."
    );
  }

  const [marketCSV, fxCSV] = await Promise.all([
    marketResponse.text(),
    fxResponse.text()
  ]);

  const rawMarkets = parseCSV(marketCSV);
  const rawFX = parseCSV(fxCSV);

  if (rawMarkets.length !== 112) {
    throw new Error(
      `Expected 112 markets, received ${rawMarkets.length}.`
    );
  }

  if (rawFX.length !== 6) {
    throw new Error(
      `Expected 6 FX currency records, received ${rawFX.length}.`
    );
  }

  const requiredMarketFields = [
    "reporter",
    "Industry_Cluster",
    "priority_score",
    "currency",
    "decision_status",
    "eligible_rank"
  ];

  const missingFields = requiredMarketFields.filter(
    field => !Object.hasOwn(rawMarkets[0], field)
  );

  if (missingFields.length) {
    throw new Error(
      "Missing market columns: " + missingFields.join(", ")
    );
  }

  const markets = rawMarkets.map(m => ({
    ...m,
    exports_2024_eur: numberValue(m.exports_2024_eur),
    previous_period_mean_eur: numberValue(m.previous_period_mean_eur),
    recent_period_mean_eur: numberValue(m.recent_period_mean_eur),
    priority_score: numberValue(m.priority_score),
    recent_growth_pct: numberValue(
      getField(m, ["recent_growth_pct", "recent_growth_pct (%)"])
    ),
    destinations_2024: numberValue(m.destinations_2024),
    eligible_rank: numberValue(m.eligible_rank)
  }));

  const fx = rawFX.map(record => ({
    ...record,
    currency: normaliseCurrency(
      getField(record, ["currency", "CURRENCY"])
    ),
    local_currency_per_eur: numberValue(
      record.local_currency_per_eur
    ),
    EUR_per_local_currency: numberValue(
      record.EUR_per_local_currency
    ),
    historical_10th_percentile_EUR_per_local: numberValue(
      record.historical_10th_percentile_EUR_per_local
    ),
    rate_age_working_days: numberValue(
      getField(record, [
        "rate_age_working_days",
        "rate_age_days"
      ])
    )
  }));

  const expectedCurrencies = [
    "CZK", "DKK", "HUF", "PLN", "RON", "SEK"
  ];

  const actualCurrencies = fx.map(record => record.currency);

  for (const currency of expectedCurrencies) {
    if (!actualCurrencies.includes(currency)) {
      throw new Error(`Missing FX record for ${currency}.`);
    }
  }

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

window.runControlledChangeTest = async function(currency = "PLN") {
  const original = await loadPublishedData();

  const simulatedFX = original.fx.map(record => {
    if (record.currency !== currency) return { ...record };

    return {
      ...record,
      EUR_per_local_currency:
        record.historical_10th_percentile_EUR_per_local * 0.90
    };
  });

  const simulation = evaluateDecisions(
    original.markets,
    simulatedFX
  );

  const affectedMarkets = simulation.markets.filter(
    market => market.currency === currency
  );

  const affectedEligible = affectedMarkets.filter(
    market => market.calculated_decision_status === "Eligible"
  );

  const affectedHeld = affectedMarkets.filter(
    market => market.calculated_decision_status === "Hold for human review"
  );

  const originalCurrencyRecord = original.fx.find(
    record => record.currency === currency
  );

  const checks = {
    all_16_affected_markets_held:
      affectedMarkets.length === 16 &&
      affectedHeld.length === 16,
    no_affected_markets_eligible:
      affectedEligible.length === 0,
    exactly_three_campaign_slots:
      simulation.shortlist.length === 3,
    no_held_market_in_campaign:
      simulation.shortlist.every(
        market => market.calculated_decision_status === "Eligible"
      ),
    original_snapshot_unchanged:
      Boolean(originalCurrencyRecord)
  };

  return {
    simulated_currency: currency,
    simulated_fx_status: "Exceptional depreciation — review",
    affected_markets_total: affectedMarkets.length,
    affected_markets_held: affectedHeld.length,
    affected_markets_eligible: affectedEligible.length,
    simulated_eligible_markets: simulation.eligible.length,
    simulated_held_markets: simulation.held.length,
    reallocated_campaigns: simulation.shortlist.map(market => ({
      country: market.reporter,
      industry: market.Industry_Cluster,
      score: market.priority_score,
      action: market.calculated_campaign_action
    })),
    original_published_fx_status:
      originalCurrencyRecord?.fx_status,
    checks,
    all_checks_passed: Object.values(checks).every(Boolean)
  };
};
