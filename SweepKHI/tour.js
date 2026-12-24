(() => {
  const steps = [
    ["#report-form", "Report a pile", "Describe it, add a photo, choose the location with the map or GPS, then press Pin this report."],
    ["#map", "Check the map", "Tap a garbage pin to see its status. Tapping an empty spot sets your report location."],
    ["#reports", "Help clean up", "Claim a report with your first name, then mark it cleaned when you finish."],
    [".ai-key-panel", "Recycling tips", "Paste your Gemini key here, then press What can be recycled? on a report with a photo."],
    [".weather-card", "Stay safe in the heat", "A heat warning shows nearby water and shade (sample data). Try Demo heatwave."]
  ];
  const style = document.createElement("style");
  style.textContent = `
    .tour-start, .tour-card { position: fixed; z-index: 5000; background: #11241f; color: #eaf5f0; border: 1px solid #5fe0b0; box-shadow: 0 8px 30px #0008; }
    .tour-start { right: 16px; bottom: 16px; padding: 11px 18px; border-radius: 999px; font-weight: 700; cursor: pointer; }
    .tour-card { left: 50%; bottom: 16px; transform: translateX(-50%); width: min(420px, calc(100vw - 24px)); padding: 16px; border-radius: 16px; font-size: 14px; }
    .tour-card p { margin: 8px 0 12px; line-height: 1.5; }
    .tour-card button { margin-right: 8px; padding: 8px 14px; border: 0; border-radius: 999px; background: #5fe0b0; color: #062219; font-weight: 700; cursor: pointer; }
    .tour-card button:disabled { opacity: .4; }
    .tour-target { outline: 4px solid #5fe0b0; outline-offset: 4px; }
    .tour-card[hidden], .tour-start[hidden] { display: none; }`;
  document.head.append(style);

  const make = (tag, text, parent) => {
    const el = document.createElement(tag);
    el.textContent = text;
    parent.append(el);
    return el;
  };
  const start = make("button", "How to use", document.body);
  start.type = "button";
  start.className = "tour-start";
  const card = make("div", "", document.body);
  card.className = "tour-card";
  card.hidden = true;
  card.setAttribute("role", "dialog");
  card.setAttribute("aria-label", "App tutorial");
  const title = make("strong", "", card);
  const text = make("p", "", card);
  const back = make("button", "Back", card);
  const next = make("button", "Next", card);
  const close = make("button", "Close", card);
  let index = 0;

  const clear = () => document.querySelector(".tour-target")?.classList.remove("tour-target");
  const show = (i) => {
    clear();
    index = i;
    const [selector, heading, body] = steps[i];
    const target = document.querySelector(selector);
    target.classList.add("tour-target");
    target.scrollIntoView({ behavior: "smooth", block: "start" });
    title.textContent = `${i + 1} of ${steps.length}: ${heading}`;
    text.textContent = body;
    back.disabled = i === 0;
    next.textContent = i === steps.length - 1 ? "Finish" : "Next";
  };
  const end = () => { clear(); card.hidden = true; start.hidden = false; };

  start.onclick = () => { card.hidden = false; start.hidden = true; show(0); };
  back.onclick = () => show(index - 1);
  next.onclick = () => index === steps.length - 1 ? end() : show(index + 1);
  close.onclick = end;
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !card.hidden) end(); });
})();
