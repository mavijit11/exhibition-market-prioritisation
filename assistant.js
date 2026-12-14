
(() => {
  "use strict";

  if (document.getElementById("nativexpo-assistant")) return;

  const WORKER_URL = "https://nativexpo-ai.mavijit201091.workers.dev/";

  const SUGGESTIONS = [
    "Show the top three markets",
    "Explain Poland Agriculture",
    "Show all market decisions",
    "Summarise FX risks",
    "Why is Romania on hold?",
    "Why is Denmark treated differently?",
    "Show growth-led scenario",
    "Are any FX rates stale?"
  ];

  const root = document.createElement("div");
  root.id = "nativexpo-assistant";

  root.innerHTML = `
    <style>
      #nativexpo-assistant {
        font-family: Arial, sans-serif;
        color: #f5f1e8;
      }

      #na-launch {
        position: fixed;
        right: 24px;
        bottom: 24px;
        z-index: 9998;
        background: #c7a66a;
        color: #101c2c;
        border: 0;
        border-radius: 30px;
        padding: 14px 21px;
        font-weight: 700;
        cursor: pointer;
        box-shadow: 0 5px 22px #0004;
      }

      #na-panel {
        position: fixed;
        right: 24px;
        bottom: 82px;
        width: min(410px, calc(100vw - 32px));
        height: min(640px, calc(100vh - 115px));
        z-index: 9999;
        background: #101c2c;
        border: 1px solid #c7a66a;
        border-radius: 15px;
        display: none;
        flex-direction: column;
        overflow: hidden;
        box-shadow: 0 12px 40px #0006;
      }

      #na-head {
        padding: 17px 18px;
        background: #17283d;
        border-bottom: 1px solid #34445a;
      }

      #na-head strong {
        font-size: 14px;
        letter-spacing: .3px;
      }

      #na-head small {
        display: block;
        color: #c7a66a;
        margin-top: 5px;
        font-size: 11px;
      }

      #na-close {
        float: right;
        background: none;
        border: 0;
        color: white;
        font-size: 22px;
        cursor: pointer;
      }

      #na-messages {
        padding: 15px;
        overflow-y: auto;
        flex: 1;
      }

      .na-msg {
        padding: 11px 13px;
        border-radius: 10px;
        margin: 0 0 11px;
        font-size: 13px;
        line-height: 1.55;
        white-space: pre-wrap;
        overflow-wrap: anywhere;
      }

      .na-bot {
        background: #1d3047;
        color: #f5f1e8;
      }

      .na-user {
        background: #c7a66a;
        color: #101c2c;
        margin-left: 35px;
      }

      #na-form {
        padding: 13px;
        border-top: 1px solid #34445a;
        display: flex;
        gap: 8px;
      }

      #na-question {
        flex: 1;
        min-width: 0;
        background: #f5f1e8;
        color: #101c2c;
        border: 0;
        border-radius: 8px;
        padding: 12px;
        font-size: 13px;
      }

      #na-send {
        background: #c7a66a;
        color: #101c2c;
        border: 0;
        border-radius: 8px;
        padding: 0 15px;
        font-weight: 700;
        cursor: pointer;
      }

      #na-send:disabled {
        opacity: .55;
        cursor: wait;
      }

      #na-suggestions {
        padding: 0 14px 12px;
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
      }

      .na-chip {
        background: #243951;
        border: 1px solid #53647a;
        color: #eee;
        padding: 7px 9px;
        border-radius: 15px;
        font-size: 11px;
        cursor: pointer;
      }

      .na-chip:disabled {
        opacity: .5;
        cursor: wait;
      }

      #na-status {
        color: #c7a66a;
        font-size: 10px;
        padding: 0 15px 8px;
      }

      @media(max-width:480px) {
        #na-launch {
          right: 16px;
          bottom: 16px;
        }

        #na-panel {
          right: 8px;
          bottom: 72px;
          width: calc(100vw - 16px);
          height: calc(100vh - 90px);
        }
      }
    </style>

    <button id="na-launch" type="button">
      Ask NativExpo Assistant
    </button>

    <section id="na-panel" aria-label="NativExpo AI decision assistant">
      <header id="na-head">
        <button id="na-close" type="button" aria-label="Close">×</button>
        <strong>NATIVEXPO DECISION ASSISTANT</strong>
        <small>OpenAI-powered • Published project data</small>
      </header>

      <div id="na-messages" aria-live="polite"></div>

      <div id="na-suggestions"></div>

      <div id="na-status">Connecting to AI service…</div>

      <form id="na-form">
        <input
          id="na-question"
          placeholder="Ask about markets, rankings or FX…"
          autocomplete="off"
          maxlength="2000"
          aria-label="Your question"
        >
        <button id="na-send" type="submit">Ask</button>
      </form>
    </section>
  `;

  document.body.appendChild(root);

  const panel = root.querySelector("#na-panel");
  const messages = root.querySelector("#na-messages");
  const input = root.querySelector("#na-question");
  const statusLine = root.querySelector("#na-status");
  const sendButton = root.querySelector("#na-send");
  const suggestions = root.querySelector("#na-suggestions");

  let busy = false;
  let greeted = false;

  function addMessage(message, who = "bot") {
    const div = document.createElement("div");
    div.className = "na-msg " + (who === "user" ? "na-user" : "na-bot");
    div.textContent = String(message || "");
    messages.appendChild(div);
    messages.scrollTop = messages.scrollHeight;
    return div;
  }

  function setBusy(value) {
    busy = value;
    sendButton.disabled = value;
    sendButton.textContent = value ? "Thinking…" : "Ask";

    suggestions.querySelectorAll("button").forEach(button => {
      button.disabled = value;
    });
  }

  async function checkWorker() {
    try {
      const response = await fetch(WORKER_URL, {
        method: "GET",
        cache: "no-store"
      });

      if (!response.ok) {
        throw new Error("Worker returned HTTP " + response.status);
      }

      const result = await response.json();

      if (result.status !== "online") {
        throw new Error("Worker did not report online status.");
      }

      statusLine.textContent =
        "AI service online • OpenAI response test pending";

    } catch (error) {
      console.error("NativExpo Worker connection:", error);

      statusLine.textContent =
        "AI service connection unavailable • Check Worker";
    }
  }

  async function askAI(question) {
    const cleanQuestion = String(question || "").trim();

    if (!cleanQuestion || busy) return;

    if (cleanQuestion.length > 2000) {
      addMessage("Please keep your question within 2,000 characters.");
      return;
    }

    addMessage(cleanQuestion, "user");
    input.value = "";
    setBusy(true);

    const waiting = addMessage("Analysing the published project data…");

    try {
      const response = await fetch(WORKER_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          question: cleanQuestion
        })
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(
          result.error || "AI service returned HTTP " + response.status
        );
      }

      if (!result.answer) {
        throw new Error("The AI service returned an empty answer.");
      }

      waiting.textContent = result.answer;

      const loaded = result.data_loaded || {};
      const details = [];

      if (loaded.markets !== undefined) {
        details.push(loaded.markets + " markets");
      }

      if (loaded.fx !== undefined) {
        details.push(loaded.fx + " FX records");
      }

      if (details.length) {
        statusLine.textContent =
          "OpenAI connected • Project data loaded: " + details.join(" • ");
      } else {
        statusLine.textContent = "OpenAI response received successfully";
      }

      console.info("NativExpo AI response:", {
        model: result.model,
        data_loaded: result.data_loaded,
        generated_at: result.generated_at
      });

    } catch (error) {
      console.error("NativExpo AI request failed:", error);

      waiting.textContent =
        "I couldn't complete that request.\n\n" +
        error.message +
        "\n\nPlease try again. If the problem continues, check the Worker logs.";

      statusLine.textContent = "AI request failed • Check connection or Worker logs";

    } finally {
      setBusy(false);
      input.focus();
    }
  }

  SUGGESTIONS.forEach(question => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "na-chip";
    button.textContent = question;

    button.addEventListener("click", () => {
      askAI(question);
    });

    suggestions.appendChild(button);
  });

  root.querySelector("#na-launch").addEventListener("click", () => {
    panel.style.display = "flex";
    input.focus();

    if (!greeted) {
      addMessage(
        "Welcome to the NativExpo AI Decision Assistant. " +
        "I can help interpret the published market priorities, " +
        "commercial indicators, FX safeguards and scenario analysis."
      );
      greeted = true;
    }
  });

  root.querySelector("#na-close").addEventListener("click", () => {
    panel.style.display = "none";
  });

  root.querySelector("#na-form").addEventListener("submit", event => {
    event.preventDefault();
    askAI(input.value);
  });

  checkWorker();

  console.info("NativExpo AI frontend initialised.");
})();
