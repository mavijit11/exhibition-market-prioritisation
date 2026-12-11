(() => {
  "use strict";

  // ============================================================
  // NATIVEXPO DECISION ASSISTANT
  // Rule-based assistant using published project data.
  // No paid API, API key, or generative-AI claim.
  // ============================================================

  // Prevent duplicate widgets if the script is included more than once.
  if (document.getElementById("nativexpo-assistant")) return;

  const SHEETS = {
    markets: "https://docs.google.com/spreadsheets/d/e/2PACX-1vRCVF7MaS6Xx-rljgd4XhLTCmdhwXVmsexBCjDg0m3SDIptwQ7pXc_X9TJlL8nRTEPiKqJdz-rKfmym/pub?gid=0&single=true&output=csv",
    fx: "https://docs.google.com/spreadsheets/d/e/2PACX-1vRCVF7MaS6Xx-rljgd4XhLTCmdhwXVmsexBCjDg0m3SDIptwQ7pXc_X9TJlL8nRTEPiKqJdz-rKfmym/pub?gid=1515558211&single=true&output=csv",
    history: "https://docs.google.com/spreadsheets/d/e/2PACX-1vRCVF7MaS6Xx-rljgd4XhLTCmdhwXVmsexBCjDg0m3SDIptwQ7pXc_X9TJlL8nRTEPiKqJdz-rKfmym/pub?gid=1126311078&single=true&output=csv",
    reach: "https://docs.google.com/spreadsheets/d/e/2PACX-1vRCVF7MaS6Xx-rljgd4XhLTCmdhwXVmsexBCjDg0m3SDIptwQ7pXc_X9TJlL8nRTEPiKqJdz-rKfmym/pub?gid=1952512411&single=true&output=csv",
    sensitivity: "https://docs.google.com/spreadsheets/d/e/2PACX-1vRCVF7MaS6Xx-rljgd4XhLTCmdhwXVmsexBCjDg0m3SDIptwQ7pXc_X9TJlL8nRTEPiKqJdz-rKfmym/pub?gid=609287047&single=true&output=csv"
  };

  const COUNTRY_NAMES = {
    PL: "Poland", CZ: "Czechia", DK: "Denmark",
    HU: "Hungary", IE: "Ireland", RO: "Romania", SE: "Sweden"
  };

  const COUNTRY_ALIASES = {
    poland: "PL", polish: "PL",
    czechia: "CZ", czech: "CZ", czechrepublic: "CZ",
    denmark: "DK", danish: "DK",
    hungary: "HU", hungarian: "HU",
    ireland: "IE", irish: "IE",
    romania: "RO", romanian: "RO",
    sweden: "SE", swedish: "SE"
  };

  const CURRENCY_MAP = {
    PL: "PLN", CZ: "CZK", DK: "DKK",
    HU: "HUF", IE: "EUR", RO: "RON", SE: "SEK"
  };

  // These are the validated results from the project's sensitivity analysis.
  const SCENARIOS = {
    growth: {
      name: "Growth-led",
      weights: "30% scale, 45% growth, 25% reach",
      rows: [
        ["PL", "Agriculture, Food & Beverage", 91.79],
        ["SE", "Energy, Fuels & Chemicals", 89.35],
        ["PL", "Energy, Fuels & Chemicals", 87.70]
      ]
    },
    scale: {
      name: "Scale-led",
      weights: "50% scale, 25% growth, 25% reach",
      rows: [
        ["PL", "Agriculture, Food & Beverage", 91.96],
        ["PL", "Electronics & Electrical Equipment", 91.07],
        ["CZ", "Electronics & Electrical Equipment", 87.28]
      ]
    },
    reach: {
      name: "Reach-led",
      weights: "30% scale, 35% growth, 35% reach",
      rows: [
        ["PL", "Agriculture, Food & Beverage", 90.89],
        ["PL", "Electronics & Electrical Equipment", 88.21],
        ["SE", "Energy, Fuels & Chemicals", 87.88]
      ]
    }
  };

  const INDUSTRY_TERMS = [
    ["agriculture", "Agriculture"], ["food", "Agriculture"],
    ["beverage", "Agriculture"], ["electronics", "Electronics"],
    ["electrical", "Electronics"], ["energy", "Energy"],
    ["chemicals", "Energy"], ["fuel", "Energy"],
    ["healthcare", "Healthcare"], ["pharmaceutical", "Healthcare"],
    ["transport", "Transport"], ["automotive", "Transport"],
    ["fashion", "Fashion"], ["textile", "Fashion"], ["leather", "Fashion"],
    ["metal", "Metals"], ["machinery", "Metals"], ["industrial", "Metals"],
    ["plastic", "Plastics"], ["rubber", "Plastics"],
    ["printing", "Printing"], ["imaging", "Printing"], ["photography", "Printing"],
    ["furniture", "Furniture"], ["wood", "Furniture"], ["interior", "Furniture"],
    ["paper", "Paper"], ["packaging", "Paper"], ["publishing", "Paper"],
    ["watch", "Watches"], ["precision", "Watches"],
    ["consumer", "Consumer"], ["leisure", "Consumer"], ["toy", "Consumer"],
    ["personalcare", "Personal Care"], ["cosmetic", "Personal Care"],
    ["art", "Arts"], ["culture", "Arts"], ["musical", "Arts"],
    ["jewellery", "Jewellery"], ["jewelry", "Jewellery"],
    ["construction", "Construction"], ["building", "Construction"]
  ];

  const normalise = value => String(value ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]/g, "");

  const get = (row, aliases) => {
    if (!row) return "";
    const keys = Object.keys(row);
    for (const alias of aliases) {
      const wanted = normalise(alias);
      const key = keys.find(k => normalise(k) === wanted);
      if (key && String(row[key]).trim() !== "") return String(row[key]).trim();
    }
    return "";
  };

  const number = value => {
    if (value === null || value === undefined || value === "") return null;
    const cleaned = String(value).trim().replace(/[€,£$,%\s]/g, "").replace(/,/g, "");
    if (!cleaned || cleaned === "-" || cleaned.toLowerCase() === "na") return null;
    const result = Number(cleaned);
    return Number.isFinite(result) ? result : null;
  };

  const money = value => {
    const n = number(value);
    return n === null ? "Not available" :
      "€" + n.toLocaleString("en-IE", { maximumFractionDigits: 0 });
  };

  const pct = value => {
    const n = number(value);
    return n === null ? "Not available" : n.toFixed(2) + "%";
  };

  const scoreOf = row => number(get(row, [
    "priority_score", "final_priority_score", "score", "weighted_score"
  ]));
  const reporterOf = row => get(row, [
    "reporter", "reporter_code", "geo"
  ]).toUpperCase();
  const industryOf = row => get(row, [
    "Industry_Cluster", "industry_cluster", "industry", "cluster"
  ]);
  const marketName = row =>
    (COUNTRY_NAMES[reporterOf(row)] || reporterOf(row) || "Unknown country") +
    " — " + (industryOf(row) || "Unknown industry");

  const growthOf = row => number(get(row, [
    "recent_growth_pct (%)", "recent_growth_pct", "growth_pct", "recent_growth"
  ]));
  const exportsOf = row => number(get(row, [
    "exports_2024_eur", "export_value_2024", "exports_2024", "export_value_eur"
  ]));
  const destinationsOf = row => number(get(row, [
    "destinations_2024", "destination_count", "destinations"
  ]));
  const decisionOf = row => get(row, [
    "decision_status", "decision", "final_decision", "recommendation", "status"
  ]);
  const fxStatusOf = row => get(row, [
    "fx_status", "currency_status", "eligibility_status"
  ]);

  const isHeld = row => {
    const status = normalise(decisionOf(row) + " " + fxStatusOf(row));
    return status.includes("hold") || status.includes("review") ||
      status.includes("ineligible");
  };

  const decisionGroup = row => {
    if (isHeld(row)) return "Hold for human review";
    const action = normalise(get(row, ["campaign_action", "action"]));
    if (action.includes("campaign")) return "Campaign";
    if (action.includes("reserve")) return "Reserve";
    return "Unclassified";
  };

  const sortedByScore = rows => [...rows].sort((a, b) =>
    (scoreOf(b) ?? -Infinity) - (scoreOf(a) ?? -Infinity)
  );

  function parseCSV(source) {
    const rows = [];
    let row = [], cell = "", quoted = false;
    for (let i = 0; i < source.length; i++) {
      const c = source[i], next = source[i + 1];
      if (c === '"' && quoted && next === '"') {
        cell += '"'; i++;
      } else if (c === '"') {
        quoted = !quoted;
      } else if (c === "," && !quoted) {
        row.push(cell); cell = "";
      } else if ((c === "\n" || c === "\r") && !quoted) {
        if (c === "\r" && next === "\n") i++;
        row.push(cell);
        if (row.some(v => v.trim() !== "")) rows.push(row);
        row = []; cell = "";
      } else {
        cell += c;
      }
    }
    if (cell.length || row.length) {
      row.push(cell);
      if (row.some(v => v.trim() !== "")) rows.push(row);
    }
    if (!rows.length) return [];
    const headers = rows.shift().map(v => v.trim().replace(/^\uFEFF/, ""));
    return rows.map(values => {
      const record = {};
      headers.forEach((header, i) => { record[header] = String(values[i] ?? "").trim(); });
      return record;
    });
  }

  async function fetchSheet(name, url) {
    const response = await fetch(url, { cache: "no-store" });
    if (!response.ok) throw new Error(name + " sheet returned HTTP " + response.status);
    const csv = await response.text();
    if (!csv.trim() || /^\s*</.test(csv)) {
      throw new Error(name + " sheet did not return CSV. Check its publication settings.");
    }
    const rows = parseCSV(csv);
    if (!rows.length) throw new Error(name + " sheet returned no data rows.");
    return rows;
  }

  async function loadData() {
    const entries = await Promise.all(
      Object.entries(SHEETS).map(async ([name, url]) =>
        [name, await fetchSheet(name, url)]
      )
    );
    const data = Object.fromEntries(entries);
    if (data.markets.length !== 112) {
      throw new Error("Market validation failed: expected 112 records, received " +
        data.markets.length + ".");
    }
    const codes = new Set(data.markets.map(reporterOf).filter(Boolean));
    if (codes.size !== 7) {
      throw new Error("Reporter validation failed: expected seven economies, found " +
        codes.size + ".");
    }
    return data;
  }

  function buildAssistant(data) {
        const root = document.createElement("div");
    root.id = "nativexpo-assistant";
    root.innerHTML = `
      <style>
        #nativexpo-assistant{font-family:Arial,sans-serif;color:#f5f1e8}
        #na-launch{position:fixed;right:24px;bottom:24px;z-index:9998;background:#c7a66a;color:#101c2c;border:0;border-radius:30px;padding:14px 21px;font-weight:700;cursor:pointer;box-shadow:0 5px 22px #0004}
        #na-panel{position:fixed;right:24px;bottom:82px;width:min(410px,calc(100vw - 32px));height:min(640px,calc(100vh - 115px));z-index:9999;background:#101c2c;border:1px solid #c7a66a;border-radius:15px;display:none;flex-direction:column;overflow:hidden;box-shadow:0 12px 40px #0006}
        #na-head{padding:17px 18px;background:#17283d;border-bottom:1px solid #34445a}
        #na-head strong{font-size:14px;letter-spacing:.3px}
        #na-head small{display:block;color:#c7a66a;margin-top:5px;font-size:11px}
        #na-close{float:right;background:none;border:0;color:white;font-size:22px;cursor:pointer}
        #na-messages{padding:15px;overflow:auto;flex:1}
        .na-msg{padding:11px 13px;border-radius:10px;margin:0 0 11px;font-size:13px;line-height:1.55;white-space:pre-wrap;overflow-wrap:anywhere}
        .na-bot{background:#1d3047;color:#f5f1e8}
        .na-user{background:#c7a66a;color:#101c2c;margin-left:35px}
        #na-form{padding:13px;border-top:1px solid #34445a;display:flex;gap:8px}
        #na-question{flex:1;min-width:0;background:#f5f1e8;color:#101c2c;border:0;border-radius:8px;padding:12px;font-size:13px}
        #na-send{background:#c7a66a;color:#101c2c;border:0;border-radius:8px;padding:0 15px;font-weight:700;cursor:pointer}
        #na-suggestions{padding:0 14px 12px;display:flex;flex-wrap:wrap;gap:6px}
        .na-chip{background:#243951;border:1px solid #53647a;color:#eee;padding:7px 9px;border-radius:15px;font-size:11px;cursor:pointer}
        #na-status{color:#c7a66a;font-size:10px;padding:0 15px 8px}
        @media(max-width:480px){#na-launch{right:16px;bottom:16px}#na-panel{right:8px;bottom:72px;width:calc(100vw - 16px);height:calc(100vh - 90px)}}
      </style>
      <button id="na-launch" type="button">Ask NativExpo Assistant</button>
      <section id="na-panel" aria-label="NativExpo decision assistant">
        <header id="na-head">
          <button id="na-close" type="button" aria-label="Close">×</button>
          <strong>NATIVEXPO DECISION ASSISTANT</strong>
          <small>Published project data • Rule-based • No API charge</small>
        </header>
        <div id="na-messages" aria-live="polite"></div>
        <div id="na-suggestions">
          <button class="na-chip" type="button">Show the top three markets</button>
          <button class="na-chip" type="button">Explain Poland Agriculture</button>
          <button class="na-chip" type="button">Show all market decisions</button>
          <button class="na-chip" type="button">Summarise FX risks</button>
          <button class="na-chip" type="button">Why is Romania on hold?</button>
          <button class="na-chip" type="button">Why is Denmark treated differently?</button>
          <button class="na-chip" type="button">Show growth-led scenario</button>
        </div>
        <div id="na-status">Loading published project data…</div>
        <form id="na-form">
          <input id="na-question" placeholder="Ask about markets, rankings or FX…" autocomplete="off" aria-label="Your question">
          <button id="na-send" type="submit">Ask</button>
        </form>
      </section>`;
    document.body.appendChild(root);

    const panel = root.querySelector("#na-panel");
    const messages = root.querySelector("#na-messages");
    const input = root.querySelector("#na-question");
    const statusLine = root.querySelector("#na-status");
    const markets = data.markets;
    const fx = data.fx;
    const history = data.history;
    const reach = data.reach;
    const sensitivity = data.sensitivity;

    const add = (message, who = "bot") => {
      const div = document.createElement("div");
      div.className = "na-msg " + (who === "user" ? "na-user" : "na-bot");
      // textContent prevents user input or source data from injecting HTML.
      div.textContent = message;
      messages.appendChild(div);
      messages.scrollTop = messages.scrollHeight;
    };

    function findCountryCode(question) {
      const q = normalise(question);
      for (const [alias, code] of Object.entries(COUNTRY_ALIASES)) {
        if (q.includes(alias)) return code;
      }
      const padded = " " + String(question).toUpperCase().replace(/[^A-Z]/g, " ") + " ";
      for (const code of Object.keys(COUNTRY_NAMES)) {
        if (padded.includes(" " + code + " ")) return code;
      }
      return "";
    }

    function findIndustryTerm(question) {
      const q = normalise(question);
      for (const [term, key] of INDUSTRY_TERMS) {
        if (q.includes(term)) return key;
      }
      return "";
    }

    function findMarket(countryCode, industryKey) {
      if (!countryCode || !industryKey) return null;
      const aliases = {
        Agriculture: ["agriculture", "food", "beverage"],
        Electronics: ["electronics", "electrical"],
        Energy: ["energy", "fuels", "chemicals"],
        Healthcare: ["healthcare", "pharmaceuticals"],
        Transport: ["transport", "automotive"],
        Fashion: ["fashion", "textiles", "leather"],
        Metals: ["metals", "machinery", "industrial"],
        Plastics: ["plastics", "rubber"],
        Printing: ["printing", "imaging", "photography"],
        Furniture: ["furniture", "wood", "interiors"],
        Paper: ["paper", "packaging", "publishing"],
        Watches: ["watches", "precision"],
        Consumer: ["consumer", "leisure", "toys"],
        "Personal Care": ["personal care", "cosmetics"],
        Arts: ["arts", "culture", "musical"],
        Jewellery: ["jewellery", "jewelry"],
        Construction: ["construction", "building"]
      };
      const terms = aliases[industryKey] || [industryKey];
      return markets.find(row => reporterOf(row) === countryCode &&
        terms.some(term => normalise(industryOf(row)).includes(normalise(term)))) || null;
    }

    function explainMarket(row) {
      if (!row) return "I could not find that country–industry combination in the published Market_Decisions sheet.";
      const score = scoreOf(row);
      const destinations = destinationsOf(row);
      const group = decisionGroup(row);
      const growth = growthOf(row);
      const exports = exportsOf(row);
      let text = marketName(row) + "\n\n";
      text += "2024 exports: " + money(exports) + "\n";
      text += "Recent growth: " + pct(growth) + "\n";
      text += "Destination reach: " + (destinations === null ? "Not available" :
        destinations + " countries and territories") + "\n";
      text += "Priority score: " + (score === null ? "Not available" : score.toFixed(2)) + "\n";
      text += "Decision group: " + group + "\n";
      text += "Published decision: " + (decisionOf(row) || "Not available") + "\n";
      text += "FX status: " + (fxStatusOf(row) || "Not available") + "\n";
      if (group === "Hold for human review") {
        text += "\nThis market is held for human review under the economy-level FX safeguard. Its commercial score remains visible; the hold is not a permanent rejection.";
      } else if (group === "Campaign") {
        text += "\nThis market is selected for the current three-slot campaign shortlist under the baseline ranking.";
      } else if (group === "Reserve") {
        text += "\nThis market remains in the eligible reserve pool and may be considered for future campaign selection.";
      }
      text += "\n\nBaseline score weights: 40% export scale, 35% recent growth and 25% destination reach.";
      text += "\n\nTrade exports are an opportunity proxy. They do not confirm willingness or ability to exhibit.";
      return text;
    }

    function fxRowForCountry(code) {
      const currency = CURRENCY_MAP[code];
      return fx.find(row => get(row, ["currency", "currency_code"]).toUpperCase() === currency) || null;
    }

    function explainFxCountry(code) {
      const currency = CURRENCY_MAP[code];
      const country = COUNTRY_NAMES[code];
      if (!currency || !country) return "I could not identify that country's currency.";
      if (currency === "EUR") {
        return country + " uses the euro, which is the project's EUR baseline. It is not subject to the foreign-currency depreciation trigger.";
      }

      const row = fxRowForCountry(code);
      if (!row) return "No published FX observation was found for " + country + " (" + currency + "). Human verification is required.";

      const status = get(row, ["fx_status", "status", "decision", "review_status"]);
      const date = get(row, ["latest_rate_date", "observation_date", "time_period", "snapshot_date", "date"]);
      const localPerEUR = number(get(row, [
        "latest_local_per_EUR", "latest_local_per_eur", "local_per_eur",
        "local_currency_per_eur", "rate_local_per_eur",
        "latest_rate_local_per_eur", "obs_value"
      ]));
      const eurPerLocal = number(get(row, [
        "latest_EUR_per_local", "latest_eur_per_local",
        "EUR_per_local_currency", "eur_per_local_currency",
        "eur_per_local"
      ]));
      const threshold = number(get(row, [
        "historical_10th_percentile_EUR_per_local",
        "historical_10th_percentile_eur_per_local",
        "p10_eur_per_local", "p10_threshold"
      ]));
      const age = number(get(row, [
        "rate_age_working_days", "rate_age_days", "working_day_age"
      ]));

      const countryMarkets = markets.filter(r => reporterOf(r) === code);
      const heldMarkets = countryMarkets.filter(isHeld);
      const isDKK = currency === "DKK";
      const exceptional = !isDKK && (
        normalise(status).includes("exceptional") ||
        (eurPerLocal !== null && threshold !== null && eurPerLocal < threshold)
      );
      const stale = normalise(status).includes("stale") || (age !== null && age > 3);
      const review = heldMarkets.length > 0 || exceptional || stale ||
        normalise(status).includes("review") || normalise(status).includes("missing");

      let out = country.toUpperCase() + " — FX DECISION EXPLANATION\n\n";
      out += "Currency: " + currency + "\n";
      out += "Latest observation: " + (date || "Not available") + "\n";
      out += "FX status: " + (status || "Not available") + "\n";
      if (localPerEUR !== null) out += "Exchange rate: " + localPerEUR.toFixed(4) + " " + currency + " per EUR\n";
      if (eurPerLocal !== null) out += "EUR per unit of local currency: " + eurPerLocal.toFixed(6) + "\n";
      if (threshold !== null) out += "Historical 10th-percentile threshold: " + threshold.toFixed(6) + " EUR per local currency\n";
      if (age !== null) out += "Rate age: " + age + " working day(s)\n";

      if (isDKK) {
        out += "\nDENMARK'S SPECIAL TREATMENT\n\n";
        out += "The Danish krone is maintained within a narrow band against the euro. The 2015–2024 ECB daily benchmark showed a median-to-10th-percentile gap of approximately 0.2157%. Therefore, DKK is monitored but excluded from the exceptional depreciation trigger. Small movements within its euro-linked exchange-rate arrangement are not treated as exceptional events.\n";
      } else if (exceptional) {
        out += "\nWHY THE FX REVIEW WAS TRIGGERED\n\n";
        out += "The EUR value of one unit of " + currency + " is below its historical 10th-percentile threshold. This indicates exceptional weakness relative to the 2015–2024 ECB daily reference-rate benchmark.\n";
      } else if (stale) {
        out += "\nWHY HUMAN REVIEW IS REQUIRED\n\nThe latest available exchange-rate observation is stale. The project requires human review when the rate is more than three working days old.\n";
      } else if (normalise(status).includes("missing")) {
        out += "\nWHY HUMAN REVIEW IS REQUIRED\n\nA current FX observation is missing. The project control requires human review when the required rate is unavailable.\n";
      } else {
        out += "\nThe published FX status does not show an exceptional depreciation trigger. The currency remains within its applicable historical monitoring rule.\n";
      }

      // Explain the business implication only when the currency is actually flagged.
      if (exceptional) {
        out += "\nBUSINESS IMPLICATION\n\nIf exhibition space is priced in euros, a weaker local currency means local exhibitors need more of their own currency to pay the same euro-denominated price. This may reduce affordability and increase commercial risk for exhibitor acquisition.\n";
      }

      out += "\nDECISION IMPACT\n\n";
      out += heldMarkets.length + " of " + countryMarkets.length +
        " " + country + " country–industry markets are currently held for human review.";
      if (review && heldMarkets.length) {
        out += " The same economy-level FX control is applied consistently across all " +
          countryMarkets.length + " industry clusters.";
        out += "\n\nReview status is a safeguard, not a permanent rejection. Commercial scores remain visible and held markets can be reconsidered after human review.";
      } else if (isDKK) {
        out += " DKK is monitored but excluded from the exceptional depreciation trigger; the Denmark markets remain eligible under the published FX control.";
      } else {
        out += " The markets remain eligible under the published FX control.";
      }
      out += "\n\nImportant: Trade exports are an opportunity proxy; they do not confirm willingness or ability to exhibit.";
      return out;
    }
        function fxAnswer() {
      if (!fx.length) return "The published FX sheet contains no readable rows.";
      const lines = fx.map(row => {
        const country = get(row, ["country", "reporter", "country_name", "economy"]);
        const currency = get(row, ["currency", "currency_code"]);
        const status = get(row, ["fx_status", "status", "decision", "review_status"]);
        const date = get(row, ["latest_rate_date", "snapshot_date", "date", "time_period", "observation_date"]);
        const dkk = currency.toUpperCase() === "DKK";
        const displayStatus = status || (dkk ? "Within historical range — DKK trigger excluded" : "Status not found");
        return "• " + (country || currency || "Currency") +
          (currency ? " (" + currency + ")" : "") +
          ": " + displayStatus + (date ? " — " + date : "");
      });
      return "LATEST PUBLISHED FX CHECKS\n\n" + lines.join("\n") +
        "\n\nA review flag triggers human review. It does not mean the market has no commercial potential. DKK is monitored but excluded from the exceptional depreciation trigger.";
    }

    function topThreeAnswer() {
      const eligible = sortedByScore(markets.filter(row => !isHeld(row) && scoreOf(row) !== null)).slice(0, 3);
      if (eligible.length !== 3) return "I could not verify three eligible markets from the published data.";
      return "TOP THREE ELIGIBLE MARKETS\n\n" + eligible.map((row, i) =>
        (i + 1) + ". " + marketName(row) +
        "\n   Priority score: " + scoreOf(row).toFixed(2) +
        "\n   2024 exports: " + money(exportsOf(row)) +
        "\n   Recent growth: " + pct(growthOf(row)) +
        "\n   Destination reach: " + (destinationsOf(row) ?? "Not available")
      ).join("\n\n") +
      "\n\nThese are the highest-scoring markets not marked for human review. Trade exports are a proxy for commercial opportunity, not proof of exhibitor demand.";
    }

    function allDecisionsAnswer() {
      const groups = {
        Campaign: [], Reserve: [],
        "Hold for human review": [], Unclassified: []
      };
      markets.forEach(row => groups[decisionGroup(row)].push(row));
      const out = "ALL MARKET DECISIONS\n\n" +
        "Total market records: " + markets.length +
        "\nCampaign: " + groups.Campaign.length +
        "\nReserve: " + groups.Reserve.length +
        "\nHold for human review: " + groups["Hold for human review"].length +
        "\nUnclassified: " + groups.Unclassified.length;
      const details = Object.entries(groups).filter(([, rows]) => rows.length).map(([label, rows]) =>
        "\n\n" + label.toUpperCase() + "\n" +
        sortedByScore(rows).map(row => marketName(row) + " | Score: " +
          (scoreOf(row) === null ? "N/A" : scoreOf(row).toFixed(2))).join("\n")
      ).join("");
      return out + details +
        "\n\nHold means human review is required; it is not a permanent rejection of the market.";
    }

    function insightsAnswer(question) {
      const q = normalise(question);
      const rows = markets.map(row => ({
        row, name: marketName(row), growth: growthOf(row),
        exports: exportsOf(row), destinations: destinationsOf(row),
        score: scoreOf(row)
      }));
      let key = "growth";
      if (q.includes("export") || q.includes("largest") || q.includes("scale")) key = "exports";
      if (q.includes("destination") || q.includes("reach")) key = "destinations";
      if (q.includes("growth") || q.includes("fastest")) key = "growth";

      const field = key;
      const sorted = rows.filter(v => v[field] !== null).sort((a, b) => b[field] - a[field]).slice(0, 5);
      const label = key === "growth" ? "HIGHEST RECENT GROWTH" :
        key === "exports" ? "LARGEST 2024 EXPORT VALUES" : "WIDEST DESTINATION REACH";
      const format = key === "growth" ? v => pct(v) :
        key === "exports" ? v => money(v) : v => String(v) + " countries and territories";
      if (!sorted.length) return "The requested metric is not available in the published market data.";
      return label + "\n\n" + sorted.map((v, i) =>
        (i + 1) + ". " + v.name + ": " + format(v[field])
      ).join("\n") +
      "\n\nThese are descriptive rankings from the published 112-market dataset. Destination reach counts partner countries and territories with positive exports, not confirmed buyers.";
    }

    function scenarioAnswer(question) {
      const q = normalise(question);
      let scenario = null;
      if (q.includes("growth")) scenario = SCENARIOS.growth;
      else if (q.includes("scale")) scenario = SCENARIOS.scale;
      else if (q.includes("reach")) scenario = SCENARIOS.reach;
      if (!scenario) {
        return "The project tested growth-led, scale-led and reach-led alternatives. Please specify which weighting scenario you want to examine.";
      }
      return scenario.name.toUpperCase() + " SCENARIO\nWeights: " + scenario.weights +
        "\n\nValidated top three:\n\n" +
        scenario.rows.map((r, i) =>
          (i + 1) + ". " + COUNTRY_NAMES[r[0]] + " — " + r[1] +
          "\n   Scenario score: " + r[2].toFixed(2)
        ).join("\n\n") +
        "\n\nThese figures are precomputed from the validated sensitivity analysis, not recalculated live. The published sensitivity sheet contains supporting analysis.";
    }

    function methodologyAnswer() {
      return "BASELINE PRIORITISATION METHODOLOGY\n\n" +
        "The baseline priority score combines three dimensions:\n" +
        "• Export scale: 40%\n• Recent growth: 35%\n• Destination reach: 25%\n\n" +
        "Recent growth compares the 2022–2024 mean with the 2019–2021 mean. Destination reach counts partner countries and territories with positive exports in 2024. The resulting score ranks country–industry opportunities.\n\n" +
        "The model supports a weekly selection of three campaign markets. FX controls operate separately as economy-level safeguards. Trade exports are an opportunity proxy, not confirmed exhibitor demand.";
    }
        function answer(question) {
      const q = String(question || "").trim();
      const nq = normalise(q);
      if (!q) return "Please enter a question.";

      if (/^(hi|hello|hey|good morning|good afternoon)\b/i.test(q)) {
        return "Hello. I can explain market priorities, all 112 decisions, export growth, destination reach, FX checks and the tested weighting scenarios. What would you like to examine?";
      }

      const code = findCountryCode(q);
      const industry = findIndustryTerm(q);

      // Specific market requests must be routed before country-level FX requests.
      if (code && industry && (
        nq.includes("explain") || nq.includes("why") ||
        nq.includes("market") || nq.includes("score") ||
        nq.includes("rank") || nq.includes("tellme") ||
        nq.includes("show")
      )) {
        const row = findMarket(code, industry);
        if (row) return explainMarket(row);
      }

      if (nq.includes("allmarket") || nq.includes("everymarket") ||
          nq.includes("112market") || nq.includes("all112") ||
          nq.includes("marketdecisions") || nq.includes("decisionstatus") ||
          nq.includes("whichmarketsshould") || nq.includes("whatshouldwedoforall")) {
        return allDecisionsAnswer();
      }

      if (nq.includes("topthree") || nq.includes("top3") ||
          nq.includes("highestranked") || nq.includes("highestpriority") ||
          nq.includes("showthetop") || nq.includes("prioritymarkets") ||
          nq.includes("campaignshortlist") || nq.includes("campaign")) {
        return topThreeAnswer();
      }

      if (nq.includes("growthled") || nq.includes("scaleled") ||
          nq.includes("reachled") || nq.includes("sensitivity") ||
          nq.includes("scenario") || nq.includes("whatif") ||
          nq.includes("moreweighttogrowth") || nq.includes("moreweighttoscale") ||
          nq.includes("moreweighttoreach")) {
        return scenarioAnswer(q);
      }

      if (nq.includes("fx") || nq.includes("currency") ||
          nq.includes("exchangerate") || nq.includes("depreciation") ||
          nq.includes("weakcurrency") || nq.includes("currencyrisk")) {
        return code ? explainFxCountry(code) : fxAnswer();
      }

      if (code && (
        nq.includes("why") || nq.includes("explain") ||
        nq.includes("hold") || nq.includes("review") ||
        nq.includes("country") || nq.includes("status")
      )) {
        return explainFxCountry(code);
      }

      if (nq.includes("methodology") || nq.includes("howisthescore") ||
          nq.includes("howdoyouscore") || nq.includes("weight") ||
          nq.includes("whatdoesthescore") || nq.includes("scoring")) {
        return methodologyAnswer();
      }

      if (nq.includes("fastestgrowth") || nq.includes("highestgrowth") ||
          nq.includes("growth") || nq.includes("export") ||
          nq.includes("largest") || nq.includes("destination") ||
          nq.includes("reach") || nq.includes("insight") ||
          nq.includes("trend") || nq.includes("biggestmarket") ||
          nq.includes("whichmarketshave")) {
        return insightsAnswer(q);
      }

      if (code && industry) {
        const row = findMarket(code, industry);
        if (row) return explainMarket(row);
      }

      if (nq.includes("hold") || nq.includes("review")) {
        const held = markets.filter(isHeld);
        return "HUMAN REVIEW SUMMARY\n\n" + held.length +
          " of " + markets.length + " markets are currently held for human review.\n\n" +
          (held.length ? held.map(row => marketName(row) + " | Score: " +
            (scoreOf(row) === null ? "N/A" : scoreOf(row).toFixed(2))).join("\n") :
            "No markets are currently held.") +
          "\n\nA hold is a safeguard, not a permanent rejection.";
      }

      return "I can answer questions using the published NativExpo project data about:\n\n" +
        "• The 112 country–industry markets and their decisions\n" +
        "• Individual country–industry market scores\n" +
        "• Export values, recent growth and destination reach\n" +
        "• Priority scores and campaign rankings\n" +
        "• FX review flags and country-level explanations\n" +
        "• Growth-led, scale-led and reach-led scenarios\n\n" +
        "I cannot reliably answer unrelated questions or make claims unsupported by the project data. Try: “Explain Poland Agriculture”, “Why is Romania on hold?” or “Show the growth-led scenario”.";
    }

    root.querySelector("#na-launch").addEventListener("click", () => {
      panel.style.display = "flex";
      input.focus();
      if (!messages.children.length) {
        add("Welcome. I use published NativExpo project data to explain market priorities, export trends, destination reach, FX checks and tested scenarios. This is a rule-based decision assistant, not a generative AI chatbot.");
      }
    });

    root.querySelector("#na-close").addEventListener("click", () => {
      panel.style.display = "none";
    });

    root.querySelectorAll(".na-chip").forEach(button => {
      button.addEventListener("click", () => {
        const question = button.textContent.trim();
        add(question, "user");
        add(answer(question));
      });
    });

    root.querySelector("#na-form").addEventListener("submit", event => {
      event.preventDefault();
      const question = input.value.trim();
      if (!question) return;
      add(question, "user");
      add(answer(question));
      input.value = "";
      input.focus();
    });

    statusLine.textContent = "Live published data loaded • " + markets.length + " markets";
    add("Published project data loaded successfully. " + markets.length +
      " market records are available. Ask a question to begin.");

    console.info("NativExpo assistant loaded:", {
      markets: markets.length, fx: fx.length,
      history: history.length, reach: reach.length,
      sensitivity: sensitivity.length
    });
  }

  async function start() {
    try {
      const data = await loadData();
      buildAssistant(data);
    } catch (error) {
      console.error("NativExpo assistant error:", error);
      if (document.getElementById("nativexpo-assistant")) return;
      const note = document.createElement("div");
      note.id = "nativexpo-assistant-error";
      note.style.cssText = "position:fixed;bottom:20px;right:20px;background:#101c2c;color:white;padding:14px;border:1px solid #c7a66a;border-radius:10px;z-index:9999;max-width:320px;font:13px Arial";
      note.textContent = "NativExpo Assistant: published data could not be loaded or validated. Check the Google Sheets CSV publication and the browser console for details.";
      document.body.appendChild(note);
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start, { once: true });
  } else {
    start();
  }
})();
