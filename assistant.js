
(() => {
  "use strict";

  // ============================================================
  // NATIVEXPO DECISION ASSISTANT
  // Free, rule-based assistant using published project data.
  // No paid API and no API key required.
  // ============================================================

  const SHEETS = {
    markets: "https://docs.google.com/spreadsheets/d/e/2PACX-1vRCVF7MaS6Xx-rljgd4XhLTCmdhwXVmsexBCjDg0m3SDIptwQ7pXc_X9TJlL8nRTEPiKqJdz-rKfmym/pub?gid=0&single=true&output=csv",
    fx: "https://docs.google.com/spreadsheets/d/e/2PACX-1vRCVF7MaS6Xx-rljgd4XhLTCmdhwXVmsexBCjDg0m3SDIptwQ7pXc_X9TJlL8nRTEPiKqJdz-rKfmym/pub?gid=1515558211&single=true&output=csv",
    history: "https://docs.google.com/spreadsheets/d/e/2PACX-1vRCVF7MaS6Xx-rljgd4XhLTCmdhwXVmsexBCjDg0m3SDIptwQ7pXc_X9TJlL8nRTEPiKqJdz-rKfmym/pub?gid=1126311078&single=true&output=csv",
    reach: "https://docs.google.com/spreadsheets/d/e/2PACX-1vRCVF7MaS6Xx-rljgd4XhLTCmdhwXVmsexBCjDg0m3SDIptwQ7pXc_X9TJlL8nRTEPiKqJdz-rKfmym/pub?gid=1952512411&single=true&output=csv",
    sensitivity: "https://docs.google.com/spreadsheets/d/e/2PACX-1vRCVF7MaS6Xx-rljgd4XhLTCmdhwXVmsexBCjDg0m3SDIptwQ7pXc_X9TJlL8nRTEPiKqJdz-rKfmym/pub?gid=609287047&single=true&output=csv"
  };

  const COUNTRY_NAMES = {
    PL: "Poland",
    CZ: "Czechia",
    DK: "Denmark",
    HU: "Hungary",
    IE: "Ireland",
    RO: "Romania",
    SE: "Sweden"
  };

  const CURRENCY_MAP = {
    PL: "PLN",
    CZ: "CZK",
    DK: "DKK",
    HU: "HUF",
    IE: "EUR",
    RO: "RON",
    SE: "SEK"
  };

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

  // ------------------------------------------------------------
  // General utilities
  // ------------------------------------------------------------

  const normalise = value =>
    String(value ?? "")
      .toLowerCase()
      .replace(/[^a-z0-9]/g, "");

  const get = (row, aliases) => {
    if (!row) return "";

    const keys = Object.keys(row);

    for (const alias of aliases) {
      const wanted = normalise(alias);
      const key = keys.find(k => normalise(k) === wanted);

      if (key && String(row[key]).trim() !== "") {
        return String(row[key]).trim();
      }
    }

    return "";
  };

  const number = value => {
    if (value === null || value === undefined || value === "") {
      return null;
    }

    const cleaned = String(value)
      .replace(/[€,£$,%\s]/g, "")
      .replace(/,/g, "");

    const result = Number(cleaned);
    return Number.isFinite(result) ? result : null;
  };

  const money = value => {
    const n = number(value);

    if (n === null) return "Not available";

    return "€" + n.toLocaleString("en-IE", {
      maximumFractionDigits: 0
    });
  };

  const pct = value => {
    const n = number(value);
    return n === null ? "Not available" : n.toFixed(1) + "%";
  };

  const scoreOf = row =>
    number(get(row, [
      "priority_score",
      "final_priority_score",
      "score",
      "weighted_score"
    ]));

  const reporterOf = row =>
    get(row, ["reporter", "reporter_code", "geo"]).toUpperCase();

  const industryOf = row =>
    get(row, [
      "Industry_Cluster",
      "industry_cluster",
      "industry",
      "cluster"
    ]);

  const marketName = row => {
    const code = reporterOf(row);
    const country = COUNTRY_NAMES[code] || code || "Unknown country";
    const industry = industryOf(row) || "Unknown industry";

    return country + " — " + industry;
  };

  const growthOf = row =>
    number(get(row, [
      "recent_growth_pct (%)",
      "recent_growth_pct",
      "growth_pct",
      "recent_growth"
    ]));

  const exportsOf = row =>
    number(get(row, [
      "exports_2024_eur",
      "export_value_2024",
      "exports_2024",
      "export_value_eur"
    ]));

  const destinationsOf = row =>
    number(get(row, [
      "destinations_2024",
      "destination_count",
      "destinations"
    ]));

  const decisionOf = row =>
    get(row, [
      "decision_status",
      "decision",
      "final_decision",
      "recommendation",
      "status"
    ]);

  const fxStatusOf = row =>
    get(row, [
      "fx_status",
      "currency_status",
      "eligibility_status"
    ]);

  const isHeld = row => {
    const text = normalise(
      decisionOf(row) + " " + fxStatusOf(row)
    );

    return text.includes("hold") ||
      text.includes("review") ||
      text.includes("ineligible");
  };

  const decisionGroup = row => {
    const eligibility = normalise(
      decisionOf(row) + " " + fxStatusOf(row)
    );

    if (
      eligibility.includes("hold") ||
      eligibility.includes("review") ||
      eligibility.includes("ineligible")
    ) {
      return "Hold for human review";
    }

    const action = normalise(
      get(row, ["campaign_action"])
    );

    if (action.includes("campaign")) return "Campaign";
    if (action.includes("reserve")) return "Reserve";

    return "Unclassified";
  };

  const sortedByScore = rows =>
    [...rows].sort((a, b) =>
      (scoreOf(b) ?? -Infinity) - (scoreOf(a) ?? -Infinity)
    );

  // ------------------------------------------------------------
  // CSV parser
  // ------------------------------------------------------------

  const parseCSV = source => {
    const rows = [];
    let row = [];
    let cell = "";
    let quoted = false;

    for (let i = 0; i < source.length; i++) {
      const c = source[i];
      const next = source[i + 1];

      if (c === '"' && quoted && next === '"') {
        cell += '"';
        i++;
      } else if (c === '"') {
        quoted = !quoted;
      } else if (c === "," && !quoted) {
        row.push(cell);
        cell = "";
      } else if ((c === "\n" || c === "\r") && !quoted) {
        if (c === "\r" && next === "\n") i++;

        row.push(cell);

        if (row.some(v => v.trim() !== "")) {
          rows.push(row);
        }

        row = [];
        cell = "";
      } else {
        cell += c;
      }
    }

    if (cell.length || row.length) {
      row.push(cell);
      if (row.some(v => v.trim() !== "")) rows.push(row);
    }

    if (!rows.length) return [];

    const headers = rows.shift().map(v =>
      v.trim().replace(/^\uFEFF/, "")
    );

    return rows.map(values => {
      const record = {};

      headers.forEach((header, i) => {
        record[header] = String(values[i] ?? "").trim();
      });

      return record;
    });
  };

  // ------------------------------------------------------------
  // Load published project data
  // ------------------------------------------------------------

  async function loadData() {
    const entries = await Promise.all(
      Object.entries(SHEETS).map(async ([name, url]) => {
        const response = await fetch(url, { cache: "no-store" });

        if (!response.ok) {
          throw new Error(
            "Could not load " + name + " sheet. HTTP " + response.status
          );
        }

        const csv = await response.text();

        if (!csv.trim() || csv.trim().startsWith("<!DOCTYPE")) {
          throw new Error(name + " sheet did not return valid CSV data.");
        }

        return [name, parseCSV(csv)];
      })
    );

    const data = Object.fromEntries(entries);

    if (!data.markets || data.markets.length !== 112) {
      throw new Error(
        "Market data validation failed. Expected 112 rows; received " +
        (data.markets || []).length + "."
      );
    }

    return data;
  }

  // ------------------------------------------------------------
  // Assistant interface
  // ------------------------------------------------------------

  function buildAssistant(data) {
    const root = document.createElement("div");
    root.id = "nativexpo-assistant";

    root.innerHTML = `
      <style>
        #nativexpo-assistant {
          font-family:Arial,sans-serif;
          color:#f5f1e8
        }
        #na-launch {
          position:fixed;right:24px;bottom:24px;z-index:9998;
          background:#c7a66a;color:#101c2c;border:0;
          border-radius:30px;padding:14px 21px;
          font-weight:700;cursor:pointer;
          box-shadow:0 5px 22px #0004
        }
        #na-panel {
          position:fixed;right:24px;bottom:82px;
          width:min(390px,calc(100vw - 32px));
          height:min(600px,calc(100vh - 115px));
          z-index:9999;background:#101c2c;
          border:1px solid #c7a66a;border-radius:15px;
          display:none;flex-direction:column;
          overflow:hidden;box-shadow:0 12px 40px #0006
        }
        #na-head {
          padding:17px 18px;background:#17283d;
          border-bottom:1px solid #34445a
        }
        #na-head strong {
          font-size:15px;letter-spacing:.3px
        }
        #na-head small {
          display:block;color:#c7a66a;margin-top:5px
        }
        #na-close {
          float:right;background:none;border:0;
          color:white;font-size:22px;cursor:pointer
        }
        #na-messages {padding:15px;overflow:auto;flex:1}
        .na-msg {
          padding:11px 13px;border-radius:10px;
          margin:0 0 11px;font-size:13px;
          line-height:1.55;white-space:pre-wrap;
          overflow-wrap:anywhere
        }
        .na-bot {background:#1d3047;color:#f5f1e8}
        .na-user {
          background:#c7a66a;color:#101c2c;
          margin-left:35px
        }
        #na-form {
          padding:13px;border-top:1px solid #34445a;
          display:flex;gap:8px
        }
        #na-question {
          flex:1;min-width:0;background:#f5f1e8;
          color:#101c2c;border:0;border-radius:8px;
          padding:12px;font-size:13px
        }
        #na-send {
          background:#c7a66a;color:#101c2c;
          border:0;border-radius:8px;padding:0 15px;
          font-weight:700;cursor:pointer
        }
        #na-suggestions {
          padding:0 14px 12px;
          display:flex;flex-wrap:wrap;gap:6px
        }
        .na-chip {
          background:#243951;border:1px solid #53647a;
          color:#eee;padding:7px 9px;
          border-radius:15px;font-size:11px;cursor:pointer
        }
      </style>

      <button id="na-launch">Ask NativExpo Assistant</button>

      <section id="na-panel">
        <header id="na-head">
          <button id="na-close" aria-label="Close">×</button>
          <strong>NATIVEXPO DECISION ASSISTANT</strong>
          <small>Published project data • No API charge</small>
        </header>

        <div id="na-messages"></div>

        <div id="na-suggestions">
          <button class="na-chip">Show the top three markets</button>
          <button class="na-chip">Explain Poland Agriculture</button>
          <button class="na-chip">Show all market decisions</button>
          <button class="na-chip">Summarise FX risks</button>
          <button class="na-chip">Why is Romania on hold?</button>
          <button class="na-chip">Why is Denmark treated differently?</button>
          <button class="na-chip">What are the main insights?</button>
        </div>

        <form id="na-form">
          <input id="na-question"
            placeholder="Ask about markets, rankings or FX…"
            autocomplete="off">
          <button id="na-send" type="submit">Ask</button>
        </form>
      </section>
    `;

    document.body.appendChild(root);

    const panel = root.querySelector("#na-panel");
    const messages = root.querySelector("#na-messages");
    const input = root.querySelector("#na-question");

    const add = (message, who = "bot") => {
      const div = document.createElement("div");
      div.className = "na-msg " +
        (who === "user" ? "na-user" : "na-bot");
      div.textContent = message;
      messages.appendChild(div);
      messages.scrollTop = messages.scrollHeight;
    };

    const markets = data.markets || [];
    const fx = data.fx || [];
    const history = data.history || [];
    const reach = data.reach || [];
    const sensitivity = data.sensitivity || [];

    // ----------------------------------------------------------
    // Market lookup
    // ----------------------------------------------------------

    function findMarket(countryCode, industryKeyword) {
      return markets.find(row =>
        reporterOf(row) === countryCode &&
        normalise(industryOf(row)).includes(
          normalise(industryKeyword)
        )
      );
    }

    function explainMarket(row) {
      if (!row) {
        return "I could not find that market in the published Market_Decisions data.";
      }

      const score = scoreOf(row);
      const destinations = destinationsOf(row);
      const growth = growthOf(row);

      return marketName(row) + "\n\n" +
        "2024 exports: " + money(exportsOf(row)) + "\n" +
        "Recent growth: " + pct(growth) + "\n" +
        "Destination reach: " +
        (destinations === null ? "Not available" :
          destinations + " countries and territories") + "\n" +
        "Priority score: " +
        (score === null ? "Not available" : score.toFixed(2)) + "\n" +
        "Decision: " + (decisionOf(row) || "Not available") + "\n" +
        "FX status: " + (fxStatusOf(row) || "Not available") +
        "\n\nThe baseline priority score weights export scale at 40%, " +
        "recent growth at 35%, and destination reach at 25%. " +
        "These indicators measure trade-market opportunity, not " +
        "confirmed exhibitor demand or willingness to participate.";
    }

    function findCountryCode(question) {
      const q = normalise(question);

      const names = {
        poland: "PL",
        czechia: "CZ",
        czechrepublic: "CZ",
        denmark: "DK",
        hungary: "HU",
        ireland: "IE",
        romania: "RO",
        sweden: "SE"
      };

      for (const [name, code] of Object.entries(names)) {
        if (q.includes(name)) return code;
      }

      for (const code of Object.keys(COUNTRY_NAMES)) {
        if (new RegExp("\\b" + code.toLowerCase() + "\\b", "i").test(question)) {
          return code;
        }
      }

      return "";
    }

    // ----------------------------------------------------------
    // FX data lookup and explanations
    // ----------------------------------------------------------

    function fxRowForCountry(countryCode) {
      const currency = CURRENCY_MAP[countryCode];

      return fx.find(row =>
        get(row, ["currency", "currency_code"]).toUpperCase() === currency
      );
    }

    function explainFxCountry(countryCode) {
      const currency = CURRENCY_MAP[countryCode];
      const country = COUNTRY_NAMES[countryCode];

      if (!currency || !country) {
        return "I could not identify the country's currency.";
      }

      if (currency === "EUR") {
        return country + " uses the euro, which is the project's EUR baseline. " +
          "It is not subject to the foreign-currency depreciation trigger.";
      }

      const row = fxRowForCountry(countryCode);

      if (!row) {
        return "I could not find the published FX observation for " +
          country + " (" + currency + "). Human verification is required.";
      }

      const status = get(row, [
        "fx_status", "status", "decision", "review_status"
      ]);

      const date = get(row, [
        "latest_rate_date", "observation_date", "time_period",
        "snapshot_date", "date"
      ]);

      const localPerEUR = number(get(row, [
        "local_per_eur", "local_currency_per_eur",
        "rate_local_per_eur", "latest_rate_local_per_eur",
        "obs_value", "local_per_EUR"
      ]));

      const eurPerLocal = number(get(row, [
        "EUR_per_local_currency", "eur_per_local_currency",
        "latest_eur_per_local", "eur_per_local"
      ]));

      const threshold = number(get(row, [
        "historical_10th_percentile_EUR_per_local",
        "historical_10th_percentile_eur_per_local",
        "p10_eur_per_local", "p10_threshold"
      ]));

      const age = number(get(row, [
        "rate_age_working_days", "rate_age_days",
        "working_day_age"
      ]));

      const countryMarkets = markets.filter(r =>
        reporterOf(r) === countryCode
      );

      const heldMarkets = countryMarkets.filter(isHeld);

      let explanation =
        country.toUpperCase() + " — FX DECISION EXPLANATION\n\n" +
        "Currency: " + currency + "\n" +
        "Latest observation: " + (date || "Not available") + "\n" +
        "FX status: " + (status || "Not available") + "\n";

      if (localPerEUR !== null) {
        explanation += "Exchange rate: " +
          localPerEUR.toFixed(4) + " " + currency + " per EUR\n";
      }

      if (eurPerLocal !== null) {
        explanation += "EUR per unit of local currency: " +
          eurPerLocal.toFixed(6) + "\n";
      }

      if (threshold !== null) {
        explanation += "Historical 10th-percentile threshold: " +
          threshold.toFixed(6) + " EUR per local currency\n";
      }

      if (age !== null) {
        explanation += "Rate age: " + age + " working day(s)\n";
      }

      explanation += "\n";

      const exceptional =
        normalise(status).includes("exceptional") ||
        (eurPerLocal !== null &&
         threshold !== null &&
         eurPerLocal < threshold);

      if (currency === "DKK") {
        explanation +=
          "DENMARK'S SPECIAL TREATMENT\n\n" +
          "The Danish krone is maintained within a narrow band against " +
          "the euro. The 2015–2024 ECB daily benchmark showed a " +
          "median-to-10th-percentile gap of approximately 0.2157%. " +
          "Therefore, DKK is monitored but excluded from the exceptional " +
          "depreciation trigger. This avoids treating small movements " +
          "within its euro-linked exchange-rate arrangement as an " +
          "exceptional event.\n\n";
      } else if (exceptional) {
        explanation +=
          "WHY THE FX REVIEW WAS TRIGGERED\n\n" +
          "The EUR value of one unit of " + currency +
          " is below its historical 10th-percentile threshold. " +
          "This indicates exceptional weakness relative to the " +
          "2015–2024 ECB daily reference-rate benchmark.\n\n";
      } else if (normalise(status).includes("stale")) {
        explanation +=
          "The latest available exchange-rate observation is stale. " +
          "The project requires human review when the rate is more " +
          "than three working days old.\n\n";
      } else {
        explanation +=
          "The published FX status does not show an exceptional " +
          "depreciation trigger. The currency remains within the " +
          "project's historical monitoring rule.\n\n";
      }

      if (exceptional) {
        explanation +=
          "BUSINESS IMPLICATION\n\n" +
          "If exhibition space is priced in euros, a weaker local " +
          "currency means local exhibitors need more of their own " +
          "currency to pay the same euro-denominated price. This may " +
          "reduce affordability and increase commercial risk for " +
          "exhibitor acquisition.\n\n";
      }

      explanation +=
        "DECISION IMPACT\n\n" +
        heldMarkets.length + " of " + countryMarkets.length +
        " " + country + " country–industry markets are currently held " +
        "for human review. The same economy-level FX control is applied " +
        "consistently across all 16 industry clusters.\n\n" +
        "Hold is a safeguard, not a permanent rejection. The commercial " +
        "scores remain visible, and the markets can be reconsidered " +
        "after human review of the currency and commercial conditions.\n\n" +
        "Important: Trade exports are an opportunity proxy; they do not " +
        "confirm willingness or ability to exhibit.";

      return explanation;
    }

    function fxAnswer() {
      if (!fx.length) {
        return "The published FX sheet contains no readable rows.";
      }

      return "LATEST PUBLISHED FX CHECKS\n\n" +
        fx.map(row => {
          const country = get(row, [
            "country", "reporter", "country_name", "economy"
          ]);
          const currency = get(row, ["currency", "currency_code"]);
          const status = get(row, [
            "fx_status", "status", "decision", "review_status"
          ]);
          const date = get(row, [
            "snapshot_date", "date", "time_period",
            "observation_date", "latest_rate_date"
          ]);

          return "• " + (country || currency || "Currency") +
            (currency ? " (" + currency + ")" : "") +
            ": " + (status || "Status not found") +
            (date ? " — " + date : "");
        }).join("\n") +
        "\n\nA review flag triggers human review. It does not mean " +
        "the market has no commercial potential.";
    }

    // ----------------------------------------------------------
    // Top three eligible markets
    // ----------------------------------------------------------

    function topThreeAnswer() {
      const eligible = sortedByScore(
        markets.filter(row => !isHeld(row) && scoreOf(row) !== null)
      ).slice(0, 3);

      if (eligible.length !== 3) {
        return "I could not verify three eligible markets from the published data.";
      }

      return "TOP THREE ELIGIBLE MARKETS\n\n" +
        eligible.map((row, i) =>
          `${i + 1}. ${marketName(row)}\n` +
          "   Priority score: " + scoreOf(row).toFixed(2) + "\n" +
          "   2024 exports: " + money(exportsOf(row)) + "\n" +
          "   Recent growth: " + pct(growthOf(row)) + "\n" +
          "   Destination reach: " +
          (destinationsOf(row) ?? "Not available")
        ).join("\n\n") +
        "\n\nThese are the highest-scoring markets not marked for FX " +
        "or human review. Trade exports are a proxy for commercial " +
        "opportunity, not proof of exhibitor demand.";
    }

    // ----------------------------------------------------------
    // All 112 market decisions
    // ----------------------------------------------------------

    function allDecisionsAnswer() {
      const groups = {
        "Campaign": [],
        "Reserve": [],
        "Hold for human review": [],
        "Unclassified": []
      };

      markets.forEach(row => {
        groups[decisionGroup(row)].push(row);
      });

      const summary =
        "ALL MARKET DECISIONS\n\n" +
        "Total market records: " + markets.length + "\n" +
        "Campaign: " + groups.Campaign.length + "\n" +
        "Reserve: " + groups.Reserve.length + "\n" +
        "Hold for human review: " +
        groups["Hold for human review"].length +
        "\nUnclassified: " + groups.Unclassified.length;

      const detail = Object.entries(groups)
        .filter(([, rows]) => rows.length)
        .map(([label, rows]) =>
          "\n\n" + label.toUpperCase() + "\n" +
          sortedByScore(rows).map(row =>
            marketName(row) +
            " | Score: " +
            (scoreOf(row) === null ? "N/A" : scoreOf(row).toFixed(2))
          ).join("\n")
        ).join("");

      return summary + detail +
        "\n\nHold means human review is required; it is not a permanent rejection of the market.";
    }

    // ----------------------------------------------------------
    // Data insights
    // ----------------------------------------------------------

    function insightsAnswer() {
      const values = markets.map(row => ({
        name: marketName(row),
        growth: growthOf(row),
        exports: exportsOf(row),
        destinations: destinationsOf(row)
      }));

      const growthLeaders = values
        .filter(v => v.growth !== null)
        .sort((a, b) => b.growth - a.growth)
        .slice(0, 5);

      const exportLeaders = values
        .filter(v => v.exports !== null)
        .sort((a, b) => b.exports - a.exports)
        .slice(0, 5);

      const reachLeaders = values
        .filter(v => v.destinations !== null)
        .sort((a, b) => b.destinations - a.destinations)
        .slice(0, 5);

      return "DATASET INSIGHTS\n\n" +
        "Market records: " + markets.length + "\n" +
        "Annual history records loaded: " + history.length + "\n" +
        "Destination-reach records loaded: " + reach.length +
        "\n\nHIGHEST RECENT GROWTH\n" +
        (growthLeaders.length
          ? growthLeaders.map((v, i) =>
              `${i + 1}. ${v.name}: ${pct(v.growth)}`
            ).join("\n")
          : "Growth data unavailable.") +
        "\n\nLARGEST 2024 EXPORT VALUES\n" +
        (exportLeaders.length
          ? exportLeaders.map((v, i) =>
              `${i + 1}. ${v.name}: ${money(v.exports)}`
            ).join("\n")
          : "Export data unavailable.") +
        "\n\nWIDEST DESTINATION REACH\n" +
        (reachLeaders.length
          ? reachLeaders.map((v, i) =>
              `${i + 1}. ${v.name}: ${v.destinations}`
            ).join("\n")
          : "Destination data unavailable.") +
        "\n\nDestination reach counts countries and territories with " +
        "positive exports; it does not count confirmed buyers.";
    }

    // ----------------------------------------------------------
    // Validated sensitivity scenarios
    // ----------------------------------------------------------

    function scenarioAnswer(question) {
      const q = normalise(question);
      let scenario;

      if (q.includes("growth")) {
        scenario = SCENARIOS.growth;
      } else if (q.includes("scale")) {
        scenario = SCENARIOS.scale;
      } else if (q.includes("reach")) {
        scenario = SCENARIOS.reach;
      } else {
        return "The project tested three alternative weighting scenarios: " +
          "growth-led, scale-led and reach-led. Please specify which scenario " +
          "you want to examine.";
      }

      return scenario.name.toUpperCase() +
        " SCENARIO\nWeights: " + scenario.weights +
        "\n\nValidated top three:\n\n" +
        scenario.rows.map((r, i) =>
          `${i + 1}. ${COUNTRY_NAMES[r[0]]} — ${r[1]}\n` +
          "   Scenario score: " + r[2].toFixed(2)
        ).join("\n\n") +
        "\n\nThese figures are precomputed from the validated sensitivity " +
        "analysis, not recalculated live. The published sensitivity sheet " +
        "contains the supporting scenario analysis.";
    }

    // ----------------------------------------------------------
    // Question routing
    // ----------------------------------------------------------

    function answer(question) {
      const q = question.toLowerCase().trim();
      const nq = normalise(q);

      if (!q) return "Please enter a question.";

      if (/^(hi|hello|hey)\b/.test(q)) {
        return "Hello. I can explain market priorities, all 112 market " +
          "decisions, export trends, destination reach, FX checks and " +
          "the tested weighting scenarios. What would you like to examine?";
      }

      const countryCode = findCountryCode(q);

      // Country-specific FX and hold explanations.
      if (
        countryCode &&
        (
          q.includes("why") ||
          q.includes("explain") ||
          q.includes("hold") ||
          q.includes("review") ||
          q.includes("currency")
        )
      ) {
        return explainFxCountry(countryCode);
      }

      // Specific Poland Agriculture explanation.
      if (
        (q.includes("why") || q.includes("explain")) &&
        countryCode === "PL" &&
        (nq.includes("agriculture") || nq.includes("food"))
      ) {
        return explainMarket(findMarket("PL", "agriculture"));
      }

      // Sensitivity questions.
      if (
        q.includes("growth-led") ||
        q.includes("growth led") ||
        q.includes("scale-led") ||
        q.includes("scale led") ||
        q.includes("reach-led") ||
        q.includes("reach led") ||
        q.includes("more weight to growth") ||
        q.includes("more weight to scale") ||
        q.includes("more weight to reach") ||
        (q.includes("what if") && q.includes("weight")) ||
        (q.includes("scenario") && q.includes("weight"))
      ) {
        return scenarioAnswer(q);
      }

      // All-market decisions.
      if (
        q.includes("all market") ||
        q.includes("every market") ||
        q.includes("112 market") ||
        q.includes("all 112") ||
        q.includes("market decisions") ||
        q.includes("decision status") ||
        q.includes("which markets should") ||
        q.includes("what should we do for all")
      ) {
        return allDecisionsAnswer();
      }

      // Specific FX questions.
      if (
        q.includes("fx") ||
        q.includes("currency") ||
        q.includes("exchange rate") ||
        q.includes("depreciation") ||
        q.includes("weak currency") ||
        q.includes("weaker currency") ||
        q.includes("currency risk")
      ) {
        if (countryCode) {
          return explainFxCountry(countryCode);
        }

        return fxAnswer();
      }

      // Dataset insights.
      if (
        q.includes("insight") ||
        q.includes("trend") ||
        q.includes("history") ||
        q.includes("growth") ||
        q.includes("export value") ||
        q.includes("exports") ||
        q.includes("largest export") ||
        q.includes("destination reach") ||
        q.includes("destinations") ||
        q.includes("biggest market") ||
        q.includes("which markets have")
      ) {
        return insightsAnswer();
      }

      // General top-ranking questions.
      if (
        q.includes("top three") ||
        q.includes("top 3") ||
        q.includes("highest ranked") ||
        q.includes("highest priority") ||
        q.includes("show the top") ||
        q.includes("priority markets") ||
        q.includes("campaign shortlist")
      ) {
        return topThreeAnswer();
      }

      // Specific country-industry market lookup.
      if (countryCode) {
        const industryTerms = [
          "agriculture",
          "food",
          "beverage",
          "electronics",
          "energy",
          "chemicals",
          "healthcare",
          "pharmaceuticals",
          "transport",
          "automotive",
          "fashion",
          "textiles",
          "leather",
          "metals",
          "machinery",
          "industrial",
          "plastics",
          "rubber",
          "printing",
          "imaging",
          "photography",
          "furniture",
          "paper",
          "watches",
          "precision",
          "consumer",
          "personal care"
        ];

        const term = industryTerms.find(word =>
          nq.includes(normalise(word))
        );

        if (term) {
          const row = findMarket(countryCode, term);

          if (row) return explainMarket(row);
        }
      }

      // General sensitivity question.
      if (
        q.includes("sensitivity") ||
        q.includes("rehears") ||
        q.includes("what if") ||
        q.includes("scenario")
      ) {
        return "The project tested baseline, growth-led, scale-led and " +
          "reach-led weighting scenarios. The baseline weights are " +
          "40% scale, 35% growth and 25% destination reach. The sensitivity " +
          "data contains " + sensitivity.length +
          " published records. Ask specifically for the growth-led, " +
          "scale-led or reach-led scenario to see its validated top three.";
      }

      return "I can answer questions using the published NativExpo project data about:\n\n" +
        "• The 112 country–industry markets and their decisions\n" +
        "• Export values, recent growth and destination reach\n" +
        "• Priority scores and market rankings\n" +
        "• FX review flags and country-level explanations\n" +
        "• Growth-led, scale-led and reach-led scenarios\n\n" +
        "I cannot reliably answer unrelated questions or make claims " +
        "unsupported by the project data. Try asking about a specific " +
        "country and industry.";
    }

    // ----------------------------------------------------------
    // Interface events
    // ----------------------------------------------------------

    root.querySelector("#na-launch").onclick = () => {
      panel.style.display = "flex";

      if (!messages.children.length) {
        add(
          "Welcome. I use published NativExpo project data to explain " +
          "market priorities, export trends, destination reach, FX checks " +
          "and tested scenarios. This is a rule-based decision assistant, " +
          "not a generative AI chatbot."
        );
      }

      input.focus();
    };

    root.querySelector("#na-close").onclick = () => {
      panel.style.display = "none";
    };

    root.querySelectorAll(".na-chip").forEach(button => {
      button.onclick = () => {
        const question = button.textContent;
        add(question, "user");
        add(answer(question));
      };
    });

    root.querySelector("#na-form").onsubmit = event => {
      event.preventDefault();

      const question = input.value.trim();
      if (!question) return;

      add(question, "user");
      add(answer(question));
      input.value = "";
    };

    add(
      "Published data loaded successfully. " +
      markets.length + " market records are available. Ask a question to begin."
    );

    console.info("NativExpo assistant data counts:", {
      markets: markets.length,
      fx: fx.length,
      history: history.length,
      reach: reach.length,
      sensitivity: sensitivity.length
    });
  }

  // ------------------------------------------------------------
  // Start
  // ------------------------------------------------------------

  async function start() {
    try {
      const data = await loadData();
      buildAssistant(data);
    } catch (error) {
      console.error("NativExpo assistant error:", error);

      const note = document.createElement("div");
      note.style.cssText =
        "position:fixed;bottom:20px;right:20px;" +
        "background:#101c2c;color:white;padding:14px;" +
        "border:1px solid #c7a66a;border-radius:10px;" +
        "z-index:9999;max-width:320px;font:13px Arial";

      note.textContent =
        "NativExpo Assistant: published data could not be loaded or validated. " +
        "Please check the Google Sheets CSV publication and market row count.";

      document.body.appendChild(note);
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start);
  } else {
    start();
  }
})();
