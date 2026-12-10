
(() => {
  const SHEETS = {
    markets: "https://docs.google.com/spreadsheets/d/e/2PACX-1vRCVF7MaS6Xx-rljgd4XhLTCmdhwXVmsexBCjDg0m3SDIptwQ7pXc_X9TJlL8nRTEPiKqJdz-rKfmym/pub?gid=0&single=true&output=csv",
    fx: "https://docs.google.com/spreadsheets/d/e/2PACX-1vRCVF7MaS6Xx-rljgd4XhLTCmdhwXVmsexBCjDg0m3SDIptwQ7pXc_X9TJlL8nRTEPiKqJdz-rKfmym/pub?gid=1515558211&single=true&output=csv",
    history: "https://docs.google.com/spreadsheets/d/e/2PACX-1vRCVF7MaS6Xx-rljgd4XhLTCmdhwXVmsexBCjDg0m3SDIptwQ7pXc_X9TJlL8nRTEPiKqJdz-rKfmym/pub?gid=1126311078&single=true&output=csv",
    reach: "https://docs.google.com/spreadsheets/d/e/2PACX-1vRCVF7MaS6Xx-rljgd4XhLTCmdhwXVmsexBCjDg0m3SDIptwQ7pXc_X9TJlL8nRTEPiKqJdz-rKfmym/pub?gid=1952512411&single=true&output=csv",
    sensitivity: "https://docs.google.com/spreadsheets/d/e/2PACX-1vRCVF7MaS6Xx-rljgd4XhLTCmdhwXVmsexBCjDg0m3SDIptwQ7pXc_X9TJlL8nRTEPiKqJdz-rKfmym/pub?gid=609287047&single=true&output=csv"
  };

  const parseCSV = (text) => {
    const rows = [];
    let row = [], cell = "", quoted = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i], next = text[i + 1];
      if (c === '"' && quoted && next === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = !quoted;
      else if (c === "," && !quoted) { row.push(cell); cell = ""; }
      else if ((c === "\n" || c === "\r") && !quoted) {
        if (c === "\r" && next === "\n") i++;
        row.push(cell);
        if (row.some(v => v.trim() !== "")) rows.push(row);
        row = []; cell = "";
      } else cell += c;
    }
    if (cell.length || row.length) {
      row.push(cell);
      rows.push(row);
    }
    if (!rows.length) return [];
    const headers = rows.shift().map(v => v.trim().replace(/^\uFEFF/, ""));
    return rows.map(values => Object.fromEntries(
      headers.map((h, i) => [h, (values[i] || "").trim()])
    ));
  };

  const normalise = value =>
    String(value || "").toLowerCase().replace(/[^a-z0-9]/g, "");

  const get = (row, aliases) => {
    const keys = Object.keys(row || {});
    for (const alias of aliases) {
      const key = keys.find(k => normalise(k) === normalise(alias));
      if (key && row[key] !== "") return row[key];
    }
    return "";
  };

  const number = value => {
    const n = Number(String(value || "").replace(/[€,%,\s]/g, ""));
    return Number.isFinite(n) ? n : null;
  };

  const money = value => {
    const n = number(value);
    return n === null ? "Not available" :
      "€" + n.toLocaleString("en-IE", { maximumFractionDigits: 0 });
  };

  const pct = value => {
    const n = number(value);
    return n === null ? "Not available" : n.toFixed(1) + "%";
  };

  const marketName = row => {
    const country = get(row, ["reporter_name", "country", "reporter", "country_name"]);
    const industry = get(row, ["Industry_Cluster", "industry_cluster", "industry", "cluster"]);
    return [country, industry].filter(Boolean).join(" — ") || "Unnamed market";
  };

  const scoreOf = row => number(get(row, [
    "priority_score", "final_priority_score", "score", "weighted_score"
  ]));

  const decisionOf = row => get(row, [
    "decision", "final_decision", "recommendation", "action", "status"
  ]);

  const isHeld = row => {
    const text = normalise(decisionOf(row) + " " +
      get(row, ["fx_status", "currency_status", "eligibility_status"]));
    return text.includes("hold") || text.includes("review") ||
      text.includes("ineligible");
  };

  async function loadData() {
    const entries = await Promise.all(
      Object.entries(SHEETS).map(async ([name, url]) => {
        const response = await fetch(url);
        if (!response.ok) throw new Error("Could not load " + name + " data.");
        return [name, parseCSV(await response.text())];
      })
    );
    return Object.fromEntries(entries);
  }

  function buildAssistant(data) {
    const root = document.createElement("div");
    root.id = "nativexpo-assistant";
    root.innerHTML = `
      <style>
        #nativexpo-assistant {font-family:Arial,sans-serif;color:#f5f1e8}
        #na-launch {position:fixed;right:24px;bottom:24px;z-index:9998;
          background:#c7a66a;color:#101c2c;border:0;border-radius:30px;
          padding:14px 21px;font-weight:700;cursor:pointer;box-shadow:0 5px 22px #0004}
        #na-panel {position:fixed;right:24px;bottom:82px;width:min(390px,calc(100vw - 32px));
          height:min(570px,calc(100vh - 115px));z-index:9999;background:#101c2c;
          border:1px solid #c7a66a;border-radius:15px;display:none;
          flex-direction:column;overflow:hidden;box-shadow:0 12px 40px #0006}
        #na-head {padding:17px 18px;background:#17283d;border-bottom:1px solid #34445a}
        #na-head strong {font-size:16px;letter-spacing:.3px}
        #na-head small {display:block;color:#c7a66a;margin-top:5px}
        #na-close {float:right;background:none;border:0;color:white;font-size:22px;cursor:pointer}
        #na-messages {padding:15px;overflow:auto;flex:1}
        .na-msg {padding:11px 13px;border-radius:10px;margin:0 0 11px;
          font-size:13px;line-height:1.55;white-space:pre-wrap}
        .na-bot {background:#1d3047;color:#f5f1e8}
        .na-user {background:#c7a66a;color:#101c2c;margin-left:35px}
        #na-form {padding:13px;border-top:1px solid #34445a;display:flex;gap:8px}
        #na-question {flex:1;min-width:0;background:#f5f1e8;color:#101c2c;
          border:0;border-radius:8px;padding:12px;font-size:13px}
        #na-send {background:#c7a66a;color:#101c2c;border:0;border-radius:8px;
          padding:0 15px;font-weight:700;cursor:pointer}
        #na-suggestions {padding:0 14px 12px;display:flex;flex-wrap:wrap;gap:6px}
        .na-chip {background:#243951;border:1px solid #53647a;color:#eee;
          padding:7px 9px;border-radius:15px;font-size:11px;cursor:pointer}
      </style>
      <button id="na-launch">Ask NativExpo Assistant</button>
      <section id="na-panel">
        <header id="na-head">
          <button id="na-close" aria-label="Close">×</button>
          <strong>NATIVEXPO DECISION ASSISTANT</strong>
          <small>Data-grounded • No API charge</small>
        </header>
        <div id="na-messages"></div>
        <div id="na-suggestions">
          <button class="na-chip">Show the top three markets</button>
          <button class="na-chip">Explain the market ranking</button>
          <button class="na-chip">Summarise FX risks</button>
          <button class="na-chip">What are the main insights?</button>
        </div>
        <form id="na-form">
          <input id="na-question" placeholder="Ask about markets, rankings or FX…" autocomplete="off">
          <button id="na-send" type="submit">Ask</button>
        </form>
      </section>`;
    document.body.appendChild(root);

    const panel = root.querySelector("#na-panel");
    const messages = root.querySelector("#na-messages");
    const add = (text, who = "bot") => {
      const div = document.createElement("div");
      div.className = "na-msg " + (who === "user" ? "na-user" : "na-bot");
      div.textContent = text;
      messages.appendChild(div);
      messages.scrollTop = messages.scrollHeight;
    };

    const markets = data.markets || [];
    const fx = data.fx || [];
    const history = data.history || [];
    const reach = data.reach || [];
    const sensitivity = data.sensitivity || [];

    const topMarkets = () => markets
      .filter(r => !isHeld(r))
      .sort((a, b) => (scoreOf(b) ?? -Infinity) - (scoreOf(a) ?? -Infinity))
      .slice(0, 3);

    function answer(question) {
      const q = question.toLowerCase();
      const top = topMarkets();

      if (/^(hi|hello|hey)\b/.test(q)) {
        return "Hello. I can help explore the 112 country–industry markets, priority scores, export trends, destination reach, FX checks and scenario sensitivity. What would you like to examine?";
      }
      
      // Handle tested weighting scenarios before general ranking questions.
      if (
        q.includes("growth-led") ||
        q.includes("growth led") ||
        q.includes("growth receives more weight") ||
        q.includes("more weight to growth") ||
        q.includes("scale-led") ||
        q.includes("scale led") ||
        q.includes("reach-led") ||
        q.includes("reach led")
      ) {
        let scenarioName = "";
        let results = [];

        if (q.includes("growth")) {
          scenarioName = "Growth-led (30% scale, 45% growth, 25% reach)";
          results = [
            ["PL — Agriculture, Food & Beverage", 91.79],
            ["SE — Energy, Fuels & Chemicals", 89.35],
            ["PL — Energy, Fuels & Chemicals", 87.70]
          ];
        } else if (q.includes("scale")) {
          scenarioName = "Scale-led (50% scale, 25% growth, 25% reach)";
          results = [
            ["PL — Agriculture, Food & Beverage", 91.96],
            ["PL — Electronics & Electrical Equipment", 91.07],
            ["CZ — Electronics & Electrical Equipment", 87.28]
          ];
        } else {
          scenarioName = "Reach-led (30% scale, 35% growth, 35% reach)";
          results = [
            ["PL — Agriculture, Food & Beverage", 90.89],
            ["PL — Electronics & Electrical Equipment", 88.21],
            ["SE — Energy, Fuels & Chemicals", 87.88]
          ];
        }

        return scenarioName + " scenario — validated top three:\n\n" +
          results.map((r, i) =>
            `${i + 1}. ${r[0]}\n   Scenario score: ${r[1].toFixed(2)}`
          ).join("\n\n") +
          "\n\nThese are precomputed sensitivity-analysis results, not a live recalculation.";
      }

      if (q.includes("top") || q.includes("highest") || q.includes("priority") ||
          q.includes("three markets") || q.includes("campaign")) {
        if (!top.length) return "I could not identify the eligible market shortlist. Please check the Market_Decisions sheet headers and published CSV.";
        return "The three highest-scoring markets not marked for review in the published decision data are:\n\n" +
          top.map((r, i) => {
            const score = scoreOf(r);
            const growth = get(r, ["recent_growth_pct", "growth_pct", "recent_growth"]);
            const destinations = get(r, ["destinations_2024", "destination_count", "destinations"]);
            return `${i + 1}. ${marketName(r)}\n   Score: ${score === null ? "Not available" : score.toFixed(2)}\n   Recent growth: ${growth ? pct(growth) : "See market data"}\n   Destinations: ${destinations || "Not available"}`;
          }).join("\n\n") +
          "\n\nThese are data-led priorities, not confirmed exhibitor demand. Check the decision and FX fields before outreach.";
      }

      if (q.includes("fx") || q.includes("currency") || q.includes("exchange")) {
        if (!fx.length) return "FX data is not available in the published sheet.";
        return "Latest published FX checks:\n\n" + fx.map(r => {
          const country = get(r, ["country", "reporter", "country_name", "economy"]);
          const currency = get(r, ["currency", "currency_code"]);
          const status = get(r, ["fx_status", "status", "decision", "review_status"]);
          const date = get(r, ["snapshot_date", "date", "time_period", "observation_date"]);
          return `• ${country || currency || "Currency"}: ${status || "Status not found"}${date ? " (" + date + ")" : ""}`;
        }).join("\n") +
        "\n\nA review flag means human review is required; it does not mean the market has no commercial potential.";
      }

      if (q.includes("insight") || q.includes("trend") || q.includes("history") ||
          q.includes("industry") || q.includes("growth")) {
        const values = markets.map(r => ({
          name: marketName(r),
          growth: number(get(r, ["recent_growth_pct", "growth_pct", "recent_growth"])),
          exports: number(get(r, ["exports_2024_eur", "export_value_2024", "exports_2024", "export_value_eur"]))
        }));
        const validGrowth = values.filter(v => v.growth !== null);
        const validExports = values.filter(v => v.exports !== null);
        const leadingGrowth = [...validGrowth].sort((a, b) => b.growth - a.growth).slice(0, 5);
        const leadingExports = [...validExports].sort((a, b) => b.exports - a.exports).slice(0, 5);
        return `Dataset overview: ${markets.length} country–industry market records are available.\n\n` +
          (leadingGrowth.length ? "Highest recent growth rates:\n" +
            leadingGrowth.map((v, i) => `${i + 1}. ${v.name}: ${pct(v.growth)}`).join("\n") : "Growth fields could not be identified in the market sheet.") +
          "\n\n" +
          (leadingExports.length ? "Largest 2024 export values:\n" +
            leadingExports.map((v, i) => `${i + 1}. ${v.name}: ${money(v.exports)}`).join("\n") : "Export-value fields could not be identified.") +
          `\n\nSupporting data loaded: ${history.length} annual history rows and ${reach.length} destination-reach rows. Trade exports are a proxy for market opportunity, not proof of exhibition demand.`;
      }

      if (q.includes("sensitivity") || q.includes("weight") || q.includes("scenario") ||
          q.includes("rehears") || q.includes("what if")) {
        return "The published Ranking_Sensitivity sheet contains the project's weight-scenario analysis. It compares baseline, scale-led, growth-led and reach-led rankings. " +
          (sensitivity.length ? `${sensitivity.length} scenario records were loaded.` : "The sensitivity sheet did not return any rows.") +
          "\n\nThe baseline weights are 40% scale, 35% growth and 25% destination reach. The analysis found that Poland Agriculture, Food & Beverage remained first across the four tested scenarios. This is a fixed, precomputed sensitivity analysis; this assistant does not invent new scenario results.";
      }

      const match = markets.find(r => {
        const text = (marketName(r) + " " + Object.values(r).join(" ")).toLowerCase();
        return q.length > 3 && q.split(/\s+/).filter(w => w.length > 3).some(w => text.includes(w));
      });
      if (match) {
        return `Market record found: ${marketName(match)}\n\n` +
          `2024 exports: ${money(get(match, ["exports_2024_eur", "export_value_2024", "exports_2024", "export_value_eur"]))}\n` +
          `Recent growth: ${pct(get(match, ["recent_growth_pct", "growth_pct", "recent_growth"]))}\n` +
          `Priority score: ${scoreOf(match) === null ? "Not available" : scoreOf(match).toFixed(2)}\n` +
          `Decision: ${decisionOf(match) || "Not available"}\n\n` +
          "This explanation uses the matching published market row. It does not establish actual buyer demand.";
      }

      return "I can answer questions about the published country–industry market rankings, export values, recent growth, destination reach, FX review flags and the four tested sensitivity scenarios.\n\nI cannot reliably answer unrelated questions or make claims unsupported by the project data. Try asking about a specific country and industry, or one of the suggested questions.";
    }

    root.querySelector("#na-launch").onclick = () => {
      panel.style.display = "flex";
      if (!messages.children.length) {
        add("Welcome. I use the published NativExpo project data to explain market priorities, export trends, destination reach, FX checks and tested scenarios. I do not use a paid AI API.");
      }
      root.querySelector("#na-question").focus();
    };
    root.querySelector("#na-close").onclick = () => panel.style.display = "none";

    root.querySelectorAll(".na-chip").forEach(button => {
      button.onclick = () => {
        const q = button.textContent;
        add(q, "user");
        add(answer(q));
      };
    });

    root.querySelector("#na-form").onsubmit = event => {
      event.preventDefault();
      const input = root.querySelector("#na-question");
      const q = input.value.trim();
      if (!q) return;
      add(q, "user");
      add(answer(q));
      input.value = "";
    };

    add("Data loaded. Ask a question to begin.");
  }

  async function start() {
    try {
      const data = await loadData();
      buildAssistant(data);
      console.info("NativExpo assistant loaded:", Object.fromEntries(
        Object.entries(data).map(([k, v]) => [k, v.length])
      ));
    } catch (error) {
      console.error("NativExpo assistant could not load:", error);
      const note = document.createElement("div");
      note.style.cssText = "position:fixed;bottom:20px;right:20px;background:#101c2c;color:white;padding:14px;border:1px solid #c7a66a;border-radius:10px;z-index:9999;max-width:320px;font:13px Arial";
      note.textContent = "NativExpo Assistant: unable to load published data. Please check that the Google Sheets CSV links are publicly published.";
      document.body.appendChild(note);
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start);
  } else {
    start();
  }
})();
