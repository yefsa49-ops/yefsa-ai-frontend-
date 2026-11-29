"use strict";

/* =========================================================
   BMY app: screens, shell and router
   (depends on bmy-core.js and bmy-pages.js)
   ========================================================= */

const root = document.getElementById("root");

function brandMark(subtitle) {
  return h("div", { class: "brand-mark" },
    h("div", { class: "brand-logo" }, "B"),
    h("div", null, h("div", { class: "brand-name" }, "BMY"), h("div", { class: "brand-sub" }, subtitle || "Business Management by Yefsa")));
}

function showScreen(...nodes) {
  document.body.classList.remove("nav-open");
  window.onhashchange = null;
  root.replaceChildren(...nodes);
}

/* ---------- Sign in ---------- */

function loginScreen(message) {
  const fields = [
    { name: "email", label: "Email", type: "email", required: true, autocomplete: "username", full: true },
    { name: "password", label: "Password", type: "password", required: true, autocomplete: "current-password", full: true }
  ];
  const form = buildForm(fields);
  const error = h("div", { class: "form-error", hidden: !message, role: "alert" }, message || "");
  const submit = h("button", { class: "btn primary", type: "submit", style: "width:100%" }, "Sign in");

  const formEl = h("form", { novalidate: true }, error, form.el, submit);
  formEl.addEventListener("submit", async event => {
    event.preventDefault();
    if (!form.validate()) return;
    submit.disabled = true;
    submit.textContent = "Signing in…";
    error.hidden = true;
    try {
      const v = form.values();
      const login = await api("/bmy/auth/login", { method: "POST", body: { email: v.email, password: v.password } });
      session.clear();
      session.save(login);
      BMY.state.user = login.user;
      BMY.state.businesses = login.businesses || [];
      BMY.state.isSuperAdmin = !!login.is_super_admin;
      if (login.must_change_password) forcedPasswordScreen();
      else afterLogin();
    } catch (e) {
      error.textContent = e.message;
      error.hidden = false;
      submit.disabled = false;
      submit.textContent = "Sign in";
    }
  });

  showScreen(h("div", { class: "auth-screen" },
    h("div", { class: "auth-card" },
      brandMark(),
      h("h1", null, "Sign in"),
      h("p", null, "Use the account your business owner created for you."),
      formEl,
      h("div", { class: "auth-links" }, h("a", { href: "index.html", class: "link-btn" }, "← Yefsa AI")))));
}

/* ---------- Password change ---------- */

function passwordCard(forced) {
  const fields = [
    { name: "current_password", label: forced ? "Temporary password" : "Current password", type: "password", required: true, full: true, autocomplete: "current-password" },
    { name: "new_password", label: "New password", type: "password", required: true, full: true, autocomplete: "new-password", hint: "At least 8 characters." },
    { name: "confirm_password", label: "Confirm new password", type: "password", required: true, full: true, autocomplete: "new-password" }
  ];
  const form = buildForm(fields);
  const error = h("div", { class: "form-error", hidden: true, role: "alert" });
  const submit = h("button", { class: "btn primary", type: "submit", style: "width:100%" }, "Update password");

  const formEl = h("form", { novalidate: true }, error, form.el, submit);
  formEl.addEventListener("submit", async event => {
    event.preventDefault();
    if (!form.validate()) return;
    submit.disabled = true;
    error.hidden = true;
    try {
      await api("/bmy/change-password", { method: "POST", body: form.values() });
      toast("Password updated");
      if (forced) afterLogin();
      else form.el.querySelectorAll("input").forEach(i => { i.value = ""; });
      submit.disabled = false;
    } catch (e) {
      error.textContent = e.message;
      error.hidden = false;
      submit.disabled = false;
    }
  });
  return formEl;
}

function forcedPasswordScreen() {
  showScreen(h("div", { class: "auth-screen" },
    h("div", { class: "auth-card" },
      brandMark(),
      h("h1", null, "Set a new password"),
      h("p", null, "You are using a temporary password. Choose your own to continue."),
      passwordCard(true),
      h("div", { class: "auth-links" }, h("button", { class: "link-btn", type: "button", onclick: logout }, "Sign out")))));
}

/* ---------- Business selection ---------- */

function afterLogin() {
  const { businesses, isSuperAdmin } = BMY.state;
  if (businesses.length === 1 && !isSuperAdmin) {
    session.selectBusiness(businesses[0]);
    startApp();
  } else if (!businesses.length && isSuperAdmin) {
    startAdmin();
  } else {
    businessScreen();
  }
}

function businessScreen() {
  const { businesses, isSuperAdmin, user } = BMY.state;
  session.clearBusiness();
  showScreen(h("div", { class: "auth-screen" },
    h("div", { class: "auth-card wide" },
      brandMark(),
      h("h1", null, "Choose a business"),
      h("p", null, "Signed in as " + ((user && (user.full_name || user.email)) || "your account") + "."),
      h("div", { class: "business-list" },
        businesses.map(b => h("button", {
          type: "button", class: "business-option",
          onclick: () => { session.selectBusiness(b); location.hash = "#/dashboard"; startApp(); }
        }, h("div", null, h("strong", null, b.business_name), h("span", { class: "muted" }, b.currency || "")), badge(b.role, "info"))),
        isSuperAdmin ? h("button", { type: "button", class: "business-option", onclick: startAdmin },
          h("div", null, h("strong", null, "Platform administration"), h("span", { class: "muted" }, "Create and review businesses")), badge("super admin", "good")) : null),
      h("div", { class: "auth-links" }, h("button", { class: "link-btn", type: "button", onclick: logout }, "Sign out")))));
}

/* ---------- Logout / session events ---------- */

function logout() {
  session.clear();
  loginScreen();
}

BMY.onSessionExpired = () => { session.clear(); loginScreen("Your session has expired. Please sign in again."); };
BMY.onPasswordChangeRequired = () => forcedPasswordScreen();

/* ---------- Navigation ---------- */

function accountPage(view) {
  const user = BMY.state.user || {};
  view.append(
    h("div", { class: "card card-pad", style: "max-width:520px;margin-bottom:16px" },
      h("h2", null, "Your profile"),
      kv([["Name", user.full_name], ["Email", user.email], ["Role", titleCase(role())], ["Business", BMY.state.business.business_name]])),
    h("div", { class: "card card-pad", style: "max-width:520px" }, h("h2", null, "Change password"), passwordCard(false))
  );
}

const NAV = [
  { key: "dashboard", label: "Dashboard", icon: "home", group: "Overview", show: () => true, render: dashboardPage },
  { key: "sales", label: "Sales", icon: "sales", group: "Trade", show: () => true, render: salesPage },
  { key: "customers", label: "Customers", icon: "users", group: "Trade", show: () => true, render: customersPage },
  { key: "inventory", label: "Inventory", icon: "box", group: "Trade", show: () => true, render: inventoryPage },
  { key: "purchases", label: "Purchases", icon: "truck", group: "Supply", show: () => can("management"), render: purchasesPage },
  { key: "suppliers", label: "Suppliers", icon: "building", group: "Supply", show: () => can("management"), render: suppliersPage },
  { key: "expenses", label: "Expenses", icon: "wallet", group: "Finance", show: () => can("management"), render: expensesPage },
  { key: "reports", label: "Reports", icon: "chart", group: "Finance", show: () => can("management"), render: reportsPage },
  { key: "employees", label: "Employees", icon: "badge", group: "People", show: () => can("people"), render: employeesPage },
  { key: "payroll", label: "Payroll", icon: "cash", group: "People", show: () => can("hr"), render: payrollPage },
  { key: "account", label: "Account", icon: "key", group: "Settings", show: () => true, render: accountPage }
];

function startApp() {
  const view = h("div", { class: "content", id: "view" });
  const title = h("h1", null, "");
  const navEl = h("nav", { class: "nav", "aria-label": "Main" });
  const allowed = NAV.filter(n => n.show());

  let lastGroup = "";
  allowed.forEach(n => {
    if (n.group !== lastGroup) { navEl.append(h("div", { class: "nav-group" }, n.group)); lastGroup = n.group; }
    navEl.append(h("a", { class: "nav-link", href: "#/" + n.key, "data-key": n.key }, icon(n.icon), n.label));
  });
  navEl.append(
    h("div", { class: "nav-group" }, "Assistant"),
    h("a", { class: "nav-link", href: "index.html" }, icon("spark"), "Yefsa AI")
  );

  const user = BMY.state.user || {};
  const canSwitch = BMY.state.businesses.length > 1 || BMY.state.isSuperAdmin;
  const sidebar = h("aside", { class: "sidebar" },
    brandMark(BMY.state.business.business_name),
    navEl,
    h("div", { class: "sidebar-foot" },
      h("div", { class: "who" }, user.full_name || user.email || ""),
      h("div", null, titleCase(role())),
      canSwitch ? h("button", { class: "btn small", type: "button", onclick: businessScreen }, "Switch business") : null,
      h("button", { class: "btn small", type: "button", onclick: logout }, "Sign out")));

  showScreen(h("div", { class: "shell" },
    sidebar,
    h("div", { class: "scrim", onclick: () => document.body.classList.remove("nav-open") }),
    h("main", { class: "main" },
      h("header", { class: "topbar" },
        h("button", { class: "btn small menu-btn", type: "button", "aria-label": "Menu",
          onclick: () => document.body.classList.toggle("nav-open") }, icon("menu")),
        title,
        h("span", { class: "biz-chip" }, h("strong", null, BMY.state.business.business_name), " · ", BMY.state.business.currency || "UGX")),
      view)));

  let token = 0;
  async function route() {
    const key = location.hash.replace("#/", "") || "dashboard";
    const page = allowed.find(n => n.key === key) || allowed[0];
    const mine = ++token;
    navEl.querySelectorAll(".nav-link").forEach(a => a.classList.toggle("active", a.dataset.key === page.key));
    title.textContent = page.label;
    document.title = page.label + " · BMY";
    document.body.classList.remove("nav-open");
    const fresh = h("div");
    view.replaceChildren(fresh);
    try {
      await page.render(fresh);
    } catch (e) {
      if (mine !== token) return;
      fresh.replaceChildren(h("div", { class: "card" }, h("div", { class: "empty" }, h("strong", null, "Something went wrong"), e.message)));
    }
  }
  window.onhashchange = route;
  route();
}

/* ---------- Platform admin ---------- */

function startAdmin() {
  const view = h("div", { class: "content" });
  const businessFields = [
    { name: "business_name", label: "Business name", required: true, full: true },
    { name: "business_type", label: "Business type" },
    { name: "currency", label: "Currency", value: "UGX" },
    { name: "business_email", label: "Business email", type: "email" },
    { name: "business_phone", label: "Business phone", type: "tel" },
    { name: "business_address", label: "Address", full: true },
    { name: "owner_full_name", label: "Owner full name", required: true },
    { name: "owner_email", label: "Owner email", type: "email", required: true }
  ];

  async function load() {
    view.replaceChildren(skeleton());
    try {
      const data = await api("/bmy/admin/dashboard");
      const d = data.dashboard || {};
      const stat = (label, value) => h("div", { class: "card stat" }, h("div", { class: "label" }, label), h("div", { class: "value" }, whole(value)));
      view.replaceChildren(
        h("div", { class: "toolbar" }, h("span", { class: "spacer" }),
          h("button", { class: "btn primary", type: "button", onclick: createBusiness }, "+ Create business")),
        h("div", { class: "stat-grid" },
          stat("Businesses", d.total_businesses), stat("Users", d.total_users), stat("Super admins", d.total_super_admins)));
    } catch (e) { view.replaceChildren(h("div", { class: "card" }, h("div", { class: "empty" }, e.message))); }
  }

  function createBusiness() {
    const form = buildForm(businessFields);
    openModal({
      title: "Create business", large: true,
      body: h("div", null, h("p", { class: "muted" }, "An owner account is created with a temporary password that is shown once."), form.el),
      actions: [{
        label: "Create business", tone: "primary",
        onClick: async () => {
          if (!form.validate()) return false;
          const result = await api("/bmy/admin/businesses", { method: "POST", body: cleanPayload(form.values(), businessFields, false) });
          const c = result.credentials || {};
          openModal({
            title: "Business created",
            body: h("div", null,
              h("p", null, "Share these credentials with the owner directly. The password is not shown again."),
              kv([["Email", c.email], ["Temporary password", h("code", null, c.temporary_password)]])),
            actions: []
          });
          load();
          return false;
        }
      }]
    });
  }

  showScreen(h("main", { class: "main" },
    h("header", { class: "topbar" },
      h("h1", null, "Platform administration"),
      BMY.state.businesses.length ? h("button", { class: "btn small", type: "button", onclick: businessScreen }, "My businesses") : null,
      h("button", { class: "btn small", type: "button", onclick: logout }, "Sign out")),
    view));
  load();
}

/* ---------- Boot ---------- */

(function boot() {
  if (session.restore()) {
    if (BMY.state.business) startApp();
    else afterLogin();
  } else {
    loginScreen();
  }
})();
