"use strict";

/* =========================================================
   BMY core: configuration, session, API client, UI helpers
   ========================================================= */

const BMY = {
  API: "https://yefsa-ai-backend.onrender.com",
  // These keys are shared with the Yefsa AI chat (script.js). Do not rename.
  KEYS: {
    token: "bmy_auth_token",
    businesses: "bmy_businesses",
    selected: "bmy_selected_business",
    user: "bmy_user",
    superAdmin: "bmy_is_super_admin"
  },
  ROLES: {
    management: ["owner", "admin", "manager"],
    hr: ["owner", "admin", "hr"],
    people: ["owner", "admin", "manager", "hr"]
  },
  state: { user: null, isSuperAdmin: false, businesses: [], business: null }
};

/* ---------- Session ---------- */

const store = {
  get(key) {
    try { return sessionStorage.getItem(key); } catch (e) { return null; }
  },
  set(key, value) {
    try { sessionStorage.setItem(key, value); } catch (e) { /* storage unavailable */ }
  },
  remove(key) {
    try { sessionStorage.removeItem(key); } catch (e) { /* storage unavailable */ }
  },
  json(key) {
    try { return JSON.parse(store.get(key)); } catch (e) { return null; }
  }
};

const session = {
  token: () => store.get(BMY.KEYS.token),
  save(login) {
    store.set(BMY.KEYS.token, login.token);
    store.set(BMY.KEYS.user, JSON.stringify(login.user || {}));
    store.set(BMY.KEYS.businesses, JSON.stringify(login.businesses || []));
    store.set(BMY.KEYS.superAdmin, login.is_super_admin ? "1" : "0");
  },
  restore() {
    if (!session.token()) return false;
    BMY.state.user = store.json(BMY.KEYS.user) || {};
    BMY.state.businesses = store.json(BMY.KEYS.businesses) || [];
    BMY.state.isSuperAdmin = store.get(BMY.KEYS.superAdmin) === "1";
    const chosen = store.json(BMY.KEYS.selected);
    if (chosen) {
      const id = chosen.business_id ?? chosen.id;
      BMY.state.business = BMY.state.businesses.find(b => b.business_id === id) || null;
    }
    return true;
  },
  selectBusiness(business) {
    BMY.state.business = business;
    store.set(BMY.KEYS.selected, JSON.stringify({ ...business, id: business.business_id }));
  },
  clearBusiness() {
    BMY.state.business = null;
    store.remove(BMY.KEYS.selected);
  },
  clear() {
    Object.values(BMY.KEYS).forEach(store.remove);
    BMY.state = { user: null, isSuperAdmin: false, businesses: [], business: null };
  }
};

const role = () => (BMY.state.business ? BMY.state.business.role : null);
const can = group => BMY.ROLES[group].includes(role());

/* ---------- API client ---------- */

class ApiError extends Error {
  constructor(message, status, code) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function api(path, { method = "GET", body, query } = {}) {
  const url = new URL(BMY.API + path);
  Object.entries(query || {}).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== "") url.searchParams.set(k, v);
  });

  const headers = { "Content-Type": "application/json" };
  const token = session.token();
  if (token) headers.Authorization = "Bearer " + token;

  let response;
  try {
    response = await fetch(url, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body)
    });
  } catch (e) {
    throw new ApiError("Cannot reach the server. Check your connection and try again.", 0);
  }

  let data = null;
  try { data = await response.json(); } catch (e) { /* empty body */ }

  if (response.status === 401 && token && path !== "/bmy/auth/login") {
    BMY.onSessionExpired();
    throw new ApiError("Your session has expired. Please sign in again.", 401);
  }
  if (response.status === 403 && data && data.code === "password_change_required") {
    BMY.onPasswordChangeRequired();
    throw new ApiError(data.error, 403, data.code);
  }
  if (!response.ok || (data && (data.status === "failed" || data.status === "error"))) {
    const message = (data && (data.error || data.message)) || "Something went wrong (" + response.status + ").";
    throw new ApiError(message, response.status, data && data.code);
  }
  return data || {};
}

const biz = path => "/bmy/business/" + BMY.state.business.business_id + path;

/* ---------- Formatting ---------- */

function money(value) {
  const currency = (BMY.state.business && BMY.state.business.currency) || "UGX";
  const amount = Number(value || 0);
  const decimals = currency === "UGX" ? 0 : 2;
  return currency + " " + amount.toLocaleString("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals
  });
}

function whole(value) {
  return Number(value || 0).toLocaleString("en-US");
}

function parseDate(value) {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

function fmtDate(value) {
  const d = parseDate(value);
  return d ? d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }) : "—";
}

function fmtDateTime(value) {
  const d = parseDate(value);
  if (!d) return "—";
  return fmtDate(value) + ", " + d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
}

const today = () => new Date().toISOString().slice(0, 10);
const titleCase = s => String(s || "").replace(/_/g, " ").replace(/\b\w/g, c => c.toUpperCase());

/* ---------- DOM helpers (no innerHTML with data) ---------- */

function append(el, kids) {
  for (const kid of kids.flat(Infinity)) {
    if (kid === null || kid === undefined || kid === false) continue;
    el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  }
}

function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs || {})) {
    if (value === null || value === undefined || value === false) continue;
    if (key === "class") el.className = value;
    else if (key.startsWith("on")) el.addEventListener(key.slice(2), value);
    else if (key === "value") el.value = value;
    else if (value === true) el.setAttribute(key, "");
    else el.setAttribute(key, value);
  }
  append(el, kids);
  return el;
}

const ICONS = {
  home: "M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z",
  sales: "M3 4h2l2.4 11h10.2L20 7H6.2M9 20a1 1 0 1 0 0-.01M17 20a1 1 0 1 0 0-.01",
  users: "M16 20v-1a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v1M9.5 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7M21 20v-1a4 4 0 0 0-3-3.9M16 4.1a3.5 3.5 0 0 1 0 6.8",
  box: "M21 8l-9-5-9 5v8l9 5 9-5zM3 8l9 5 9-5M12 13v8",
  truck: "M2 6h12v10H2zM14 9h4l3 3v4h-7M6 19a2 2 0 1 0 0-.01M17 19a2 2 0 1 0 0-.01",
  wallet: "M3 7a2 2 0 0 1 2-2h14v4M3 7v11a2 2 0 0 0 2 2h16V9H5a2 2 0 0 1-2-2M17 14h.01",
  badge: "M4 7h16v12H4zM9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M4 13h16",
  cash: "M3 6h18v12H3zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6",
  chart: "M4 20V10M10 20V4M16 20v-7M22 20H2",
  spark: "M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 17l.8 2.2L22 20l-2.2.8L19 23l-.8-2.2L16 20l2.2-.8z",
  key: "M15 7a4 4 0 1 1-3.2 6.4L4 21v-3l2-2h2v-2l3-3A4 4 0 0 1 15 7",
  out: "M9 21H5a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h4M16 17l5-5-5-5M21 12H9",
  menu: "M4 6h16M4 12h16M4 18h16",
  building: "M4 21V5l8-2v18M12 9l8 2v10M8 9h.01M8 13h.01M8 17h.01M16 15h.01M16 19h.01"
};

function icon(name) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.8");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("d", ICONS[name] || ICONS.box);
  svg.append(path);
  return svg;
}

function badge(text, tone) {
  return h("span", { class: "badge" + (tone ? " " + tone : "") }, titleCase(text));
}

const statusTone = status => ({
  paid: "good", active: "good", received: "good", processed: "good",
  partial: "warn", pending: "warn", unpaid: "warn",
  cancelled: "bad", voided: "bad", inactive: "bad", suspended: "bad"
}[String(status || "").toLowerCase()] || "");

/* ---------- Toasts and dialogs ---------- */

function toast(message, type) {
  const el = h("div", { class: "toast" + (type === "error" ? " error" : ""), role: "status" }, message);
  document.getElementById("toasts").append(el);
  setTimeout(() => el.remove(), type === "error" ? 6000 : 3500);
}

const fail = error => toast(error && error.message ? error.message : String(error), "error");

function closeModal() {
  const dialog = document.getElementById("modal");
  if (dialog.open) dialog.close();
  dialog.replaceChildren();
}

/**
 * Opens a modal. `actions` is a list of { label, tone, onClick }.
 * onClick may return a promise; the dialog closes when it resolves to anything but false.
 */
function openModal({ title, body, actions = [], large = false, closeLabel = "Cancel" }) {
  const dialog = document.getElementById("modal");
  dialog.className = large ? "large" : "";
  const errorBox = h("div", { class: "form-error", hidden: true, role: "alert" });
  const buttons = actions.map(action => {
    const button = h("button", { type: "button", class: "btn " + (action.tone || "") }, action.label);
    button.addEventListener("click", async () => {
      button.disabled = true;
      errorBox.hidden = true;
      try {
        const result = await action.onClick();
        if (result !== false) closeModal();
      } catch (error) {
        errorBox.textContent = error.message || String(error);
        errorBox.hidden = false;
      } finally {
        button.disabled = false;
      }
    });
    return button;
  });

  dialog.replaceChildren(
    h("div", { class: "modal-head" },
      h("h2", null, title),
      h("button", { type: "button", class: "icon-btn", "aria-label": "Close", onclick: closeModal }, "×")
    ),
    h("div", { class: "modal-body" }, errorBox, body),
    h("div", { class: "modal-foot" },
      h("button", { type: "button", class: "btn", onclick: closeModal }, actions.length ? closeLabel : "Close"),
      buttons
    )
  );
  if (!dialog.open) dialog.showModal();
  const first = dialog.querySelector("input, select, textarea");
  if (first) first.focus();
}

document.addEventListener("click", event => {
  const dialog = document.getElementById("modal");
  if (event.target === dialog) closeModal();
});

function confirmAction({ title, message, label = "Confirm", tone = "primary", onConfirm }) {
  openModal({
    title,
    body: h("p", null, message),
    actions: [{ label, tone, onClick: onConfirm }]
  });
}

/* ---------- Forms ---------- */

/**
 * fields: [{ name, label, type, required, options:[{value,label}], hint, full, value, min, step }]
 * Returns { el, values(), field(name) }.
 */
function buildForm(fields) {
  const inputs = {};
  const grid = h("div", { class: "form-grid" });

  fields.forEach(f => {
    let input;
    const common = { id: "f_" + f.name, name: f.name, required: !!f.required };
    if (f.type === "select") {
      input = h("select", common, (f.options || []).map(o =>
        h("option", { value: o.value }, o.label)));
      input.value = f.value ?? (f.options && f.options[0] ? f.options[0].value : "");
    } else if (f.type === "textarea") {
      input = h("textarea", common);
      input.value = f.value ?? "";
    } else {
      input = h("input", {
        ...common,
        type: f.type || "text",
        min: f.min,
        step: f.step,
        autocomplete: f.autocomplete || "off",
        placeholder: f.placeholder
      });
      input.value = f.value ?? "";
    }
    if (f.disabled) input.disabled = true;
    inputs[f.name] = input;
    grid.append(h("div", { class: "field" + (f.full ? " full" : "") },
      h("label", { for: common.id }, f.label + (f.required ? " *" : "")),
      input,
      f.hint ? h("span", { class: "hint" }, f.hint) : null
    ));
  });

  return {
    el: grid,
    field: name => inputs[name],
    values() {
      const out = {};
      fields.forEach(f => {
        if (f.disabled) return;
        const raw = inputs[f.name].value;
        if (f.type === "number") out[f.name] = raw === "" ? null : Number(raw);
        else out[f.name] = typeof raw === "string" ? raw.trim() : raw;
      });
      return out;
    },
    validate() {
      for (const f of fields) {
        const input = inputs[f.name];
        if (!input.checkValidity()) {
          input.reportValidity();
          return false;
        }
      }
      return true;
    }
  };
}

/* ---------- Tables ---------- */

/**
 * columns: [{ key, label, num, render(row) }]
 * options: { empty:{title,text}, onRow(row), actions(row) -> node[] }
 */
function dataTable(columns, rows, options = {}) {
  if (!rows.length) {
    const empty = options.empty || { title: "Nothing here yet", text: "" };
    return h("div", { class: "empty" }, h("strong", null, empty.title), empty.text);
  }
  const head = h("tr", null,
    columns.map(c => h("th", { class: c.num ? "num" : "" }, c.label)),
    options.actions ? h("th", null, "") : null
  );
  const body = rows.map(row => {
    const tr = h("tr", { class: options.onRow ? "clickable" : "" },
      columns.map(c => h("td", { class: c.num ? "num" : "" },
        c.render ? c.render(row) : (row[c.key] ?? "—"))),
      options.actions ? h("td", null, h("div", { class: "row-actions" }, options.actions(row))) : null
    );
    if (options.onRow) tr.addEventListener("click", event => {
      if (!event.target.closest("button, a")) options.onRow(row);
    });
    return tr;
  });
  return h("div", { class: "table-wrap" }, h("table", null, h("thead", null, head), h("tbody", null, body)));
}

function skeleton() {
  return h("div", { class: "card" }, h("div", { class: "skeleton", style: "width:40%" }),
    h("div", { class: "skeleton" }), h("div", { class: "skeleton" }), h("div", { class: "skeleton", style: "width:70%" }));
}

function actionButton(label, onClick, tone) {
  return h("button", { type: "button", class: "btn small " + (tone || ""), onclick: onClick }, label);
}

function kv(pairs) {
  return h("div", { class: "kv" }, pairs.map(([k, v]) =>
    h("div", null, h("div", { class: "k" }, k), h("div", { class: "v" }, v ?? "—"))));
}

/** Lowercase text match across several keys of a row. */
function matches(row, keys, term) {
  if (!term) return true;
  const needle = term.toLowerCase();
  return keys.some(k => String(row[k] ?? "").toLowerCase().includes(needle));
}
