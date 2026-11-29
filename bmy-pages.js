"use strict";

/* =========================================================
   BMY pages. Each page is: async render(view) => void
   ========================================================= */

/** The API names list keys inconsistently, so prefer the expected key and fall back to the first array. */
function listFrom(data, key) {
  if (Array.isArray(data[key])) return data[key];
  const found = Object.values(data).find(Array.isArray);
  return found || [];
}

const PAYMENT_METHODS = ["Cash", "Mobile Money", "Bank Transfer", "Card", "Cheque"]
  .map(m => ({ value: m, label: m }));

/** Remove blank optional values so the API applies its own defaults. */
function cleanPayload(values, fields, isUpdate) {
  const out = {};
  fields.forEach(f => {
    if (f.disabled || !(f.name in values)) return;
    const v = values[f.name];
    const blank = v === "" || v === null || Number.isNaN(v);
    if (blank) {
      if (isUpdate && !f.required && f.type !== "number" && f.type !== "date") out[f.name] = null;
      return;
    }
    out[f.name] = v;
  });
  return out;
}

function pageToolbar({ onSearch, buttons = [] }) {
  const search = h("input", { class: "search", type: "search", placeholder: "Search…", "aria-label": "Search" });
  search.addEventListener("input", () => onSearch(search.value.trim()));
  return h("div", { class: "toolbar" }, onSearch ? search : null, h("span", { class: "spacer" }), buttons);
}

/* ---------------------------------------------------------
   Generic CRUD page (customers, suppliers, expenses, products)
   --------------------------------------------------------- */
function crudPage(cfg) {
  return async function render(view) {
    let rows = [];
    let term = "";
    const holder = h("div", { class: "card" });
    const writable = cfg.canWrite ? cfg.canWrite() : true;

    function paint() {
      const visible = rows.filter(r => matches(r, cfg.search, term));
      holder.replaceChildren(dataTable(cfg.columns(), visible, {
        empty: { title: cfg.emptyTitle, text: cfg.emptyText || "" },
        actions: row => [
          cfg.rowActions ? cfg.rowActions(row, load) : null,
          writable ? actionButton("Edit", () => openForm(row)) : null,
          writable && cfg.deletable !== false ? actionButton("Delete", () => remove(row), "danger") : null
        ]
      }));
    }

    async function load() {
      holder.replaceChildren(skeleton());
      try {
        const data = await api(biz(cfg.path));
        rows = listFrom(data, cfg.listKey);
        paint();
      } catch (e) {
        holder.replaceChildren(h("div", { class: "empty" }, h("strong", null, "Could not load"), e.message));
      }
    }

    function openForm(row) {
      const fields = cfg.fields(row);
      const form = buildForm(fields);
      openModal({
        title: (row ? "Edit " : "Add ") + cfg.singular,
        body: form.el,
        actions: [{
          label: row ? "Save changes" : "Save",
          tone: "primary",
          onClick: async () => {
            if (!form.validate()) return false;
            const payload = cleanPayload(form.values(), fields, !!row);
            if (row) await api(biz(cfg.path + "/" + row[cfg.idKey]), { method: "PUT", body: payload });
            else await api(biz(cfg.path), { method: "POST", body: payload });
            toast(cfg.singular[0].toUpperCase() + cfg.singular.slice(1) + " saved");
            load();
          }
        }]
      });
    }

    function remove(row) {
      confirmAction({
        title: "Delete " + cfg.singular,
        message: "Delete \"" + cfg.label(row) + "\"? This cannot be undone.",
        label: "Delete",
        tone: "danger solid",
        onConfirm: async () => {
          await api(biz(cfg.path + "/" + row[cfg.idKey]), { method: "DELETE" });
          toast("Deleted");
          load();
        }
      });
    }

    view.append(
      pageToolbar({
        onSearch: value => { term = value; paint(); },
        buttons: [
          cfg.toolbar ? cfg.toolbar(load) : null,
          writable ? h("button", { class: "btn primary", type: "button", onclick: () => openForm(null) }, "+ Add " + cfg.singular) : null
        ]
      }),
      holder
    );
    await load();
  };
}

const customersPage = crudPage({
  path: "/customers", listKey: "customers", idKey: "customer_id", singular: "customer",
  search: ["full_name", "phone", "email"], label: r => r.full_name,
  emptyTitle: "No customers yet", emptyText: "Add customers to link them to sales.",
  columns: () => [
    { label: "Name", render: r => h("strong", null, r.full_name) },
    { label: "Phone", key: "phone" },
    { label: "Email", key: "email" },
    { label: "Address", key: "address" }
  ],
  fields: r => [
    { name: "full_name", label: "Full name", required: true, value: r && r.full_name, full: true },
    { name: "phone", label: "Phone", type: "tel", value: r && r.phone },
    { name: "email", label: "Email", type: "email", value: r && r.email },
    { name: "address", label: "Address", type: "textarea", value: r && r.address, full: true }
  ]
});

const suppliersPage = crudPage({
  path: "/suppliers", listKey: "suppliers", idKey: "supplier_id", singular: "supplier",
  search: ["supplier_name", "contact_person", "phone", "email"], label: r => r.supplier_name,
  canWrite: () => can("management"),
  emptyTitle: "No suppliers yet", emptyText: "Add the businesses you buy stock from.",
  columns: () => [
    { label: "Supplier", render: r => h("strong", null, r.supplier_name) },
    { label: "Contact", key: "contact_person" },
    { label: "Phone", key: "phone" },
    { label: "Email", key: "email" }
  ],
  fields: r => [
    { name: "supplier_name", label: "Supplier name", required: true, value: r && r.supplier_name, full: true },
    { name: "contact_person", label: "Contact person", value: r && r.contact_person },
    { name: "phone", label: "Phone", type: "tel", value: r && r.phone },
    { name: "email", label: "Email", type: "email", value: r && r.email },
    { name: "address", label: "Address", type: "textarea", value: r && r.address, full: true }
  ]
});

const EXPENSE_CATEGORIES = ["Rent", "Utilities", "Transport", "Salaries", "Supplies", "Marketing", "Maintenance", "Taxes", "Other"]
  .map(c => ({ value: c, label: c }));

const expensesPage = crudPage({
  path: "/expenses", listKey: "expenses", idKey: "expense_id", singular: "expense",
  search: ["expense_title", "category", "payment_method", "description"], label: r => r.expense_title,
  canWrite: () => can("management"),
  emptyTitle: "No expenses recorded", emptyText: "Record rent, transport and other costs here.",
  columns: () => [
    { label: "Date", render: r => fmtDate(r.expense_date) },
    { label: "Expense", render: r => h("strong", null, r.expense_title) },
    { label: "Category", key: "category" },
    { label: "Method", key: "payment_method" },
    { label: "Amount", num: true, render: r => money(r.amount) }
  ],
  fields: r => [
    { name: "expense_title", label: "Title", required: true, value: r && r.expense_title, full: true },
    { name: "category", label: "Category", type: "select", options: EXPENSE_CATEGORIES, value: r && r.category },
    { name: "amount", label: "Amount", type: "number", required: true, min: "0.01", step: "0.01", value: r && r.amount },
    { name: "payment_method", label: "Payment method", type: "select", options: PAYMENT_METHODS, value: r && r.payment_method },
    { name: "expense_date", label: "Date", type: "date", value: (r && String(r.expense_date || "").slice(0, 10)) || today() },
    { name: "description", label: "Notes", type: "textarea", value: r && r.description, full: true }
  ]
});

/* ---------------------------------------------------------
   Inventory (products + stock adjustments)
   --------------------------------------------------------- */
const isLow = p => Number(p.quantity_in_stock || 0) <= Number(p.reorder_level || 0);

function stockAdjustModal(product, reload) {
  const fields = [
    { name: "adjustment_type", label: "Adjustment", type: "select", options: [
      { value: "increase", label: "Increase stock" }, { value: "decrease", label: "Decrease stock" }] },
    { name: "quantity_changed", label: "Quantity", type: "number", required: true, min: "1", step: "1" },
    { name: "reason", label: "Reason", required: true, full: true, placeholder: "e.g. Damaged goods, recount" },
    { name: "notes", label: "Notes", type: "textarea", full: true }
  ];
  const form = buildForm(fields);
  openModal({
    title: "Adjust stock · " + product.product_name,
    body: h("div", null, h("p", { class: "muted" }, "Current stock: " + whole(product.quantity_in_stock)), form.el),
    actions: [{
      label: "Apply adjustment", tone: "primary",
      onClick: async () => {
        if (!form.validate()) return false;
        await api(biz("/stock-adjustments"), {
          method: "POST",
          body: { product_id: product.product_id, ...cleanPayload(form.values(), fields, false) }
        });
        toast("Stock updated");
        reload();
      }
    }]
  });
}

async function stockHistoryModal() {
  openModal({ title: "Stock adjustment history", large: true, body: skeleton() });
  try {
    const data = await api(biz("/stock-adjustments"));
    const rows = listFrom(data, "adjustments");
    const body = dataTable([
      { label: "Date", render: r => fmtDateTime(r.created_at) },
      { label: "Product", key: "product_name" },
      { label: "Type", render: r => badge(r.adjustment_type, r.adjustment_type === "increase" ? "good" : "warn") },
      { label: "Change", num: true, render: r => whole(r.quantity_changed) },
      { label: "Stock", num: true, render: r => whole(r.previous_quantity) + " → " + whole(r.new_quantity) },
      { label: "Reason", key: "reason" },
      { label: "By", key: "performed_by_name" }
    ], rows, { empty: { title: "No adjustments yet" } });
    document.querySelector("#modal .modal-body").replaceChildren(body);
  } catch (e) { fail(e); }
}

const inventoryPage = crudPage({
  path: "/products", listKey: "products", idKey: "product_id", singular: "product",
  search: ["product_name", "sku", "description"], label: r => r.product_name,
  canWrite: () => can("management"),
  emptyTitle: "No products yet", emptyText: "Add your first product to start selling.",
  columns: () => [
    { label: "Product", render: r => h("div", null, h("strong", null, r.product_name), r.sku ? h("div", { class: "muted" }, r.sku) : null) },
    { label: "Cost", num: true, render: r => money(r.purchase_price) },
    { label: "Price", num: true, render: r => money(r.selling_price) },
    { label: "In stock", num: true, render: r => whole(r.quantity_in_stock) },
    { label: "Status", render: r => (Number(r.quantity_in_stock) === 0 ? badge("out of stock", "bad") : isLow(r) ? badge("low stock", "warn") : badge("in stock", "good")) }
  ],
  rowActions: (row, reload) => (role() === "owner"
    ? actionButton("Adjust stock", () => stockAdjustModal(row, reload)) : null),
  toolbar: () => (role() === "owner"
    ? h("button", { class: "btn", type: "button", onclick: stockHistoryModal }, "Stock history") : null),
  fields: r => [
    { name: "product_name", label: "Product name", required: true, value: r && r.product_name, full: true },
    { name: "sku", label: "SKU", value: r && r.sku },
    { name: "reorder_level", label: "Reorder level", type: "number", min: "0", step: "1", value: r ? r.reorder_level : 5 },
    { name: "purchase_price", label: "Cost price", type: "number", min: "0", step: "0.01", value: r && r.purchase_price },
    { name: "selling_price", label: "Selling price", type: "number", required: true, min: "0", step: "0.01", value: r && r.selling_price },
    ...(r ? [] : [{ name: "quantity_in_stock", label: "Opening stock", type: "number", min: "0", step: "1", value: 0,
      hint: "Later changes go through stock adjustments or purchases." }]),
    { name: "description", label: "Description", type: "textarea", value: r && r.description, full: true }
  ]
});

/* ---------------------------------------------------------
   Shared lookups and line-item editor (sales + purchases)
   --------------------------------------------------------- */
async function loadLookup(path, key) {
  try { return listFrom(await api(biz(path)), key); } catch (e) { return []; }
}

/**
 * Line item editor. mode "sale": price from product. mode "purchase": editable unit cost.
 */
function lineItemEditor(products, mode) {
  const list = h("div", { class: "line-items" });
  const totalEl = h("strong", null, money(0));
  const lines = [];

  function recalc() {
    const total = lines.reduce((sum, l) => sum + l.subtotal(), 0);
    totalEl.textContent = money(total);
  }

  function addLine() {
    const select = h("select", { "aria-label": "Product" },
      h("option", { value: "" }, "Select product…"),
      products.map(p => h("option", { value: p.product_id },
        p.product_name + (mode === "sale" ? " · " + whole(p.quantity_in_stock) + " in stock" : ""))));
    const qty = h("input", { type: "number", min: "1", step: "1", value: "1", "aria-label": "Quantity" });
    const price = h("input", {
      type: "number", min: "0", step: "0.01", class: "li-price", "aria-label": "Unit price",
      readonly: mode === "sale" ? true : null
    });
    const remove = h("button", { type: "button", class: "icon-btn", "aria-label": "Remove line" }, "×");
    const row = h("div", { class: "line-item" }, select, qty, price, remove);

    const line = {
      product: () => products.find(p => String(p.product_id) === select.value),
      quantity: () => Number(qty.value || 0),
      unit: () => Number(price.value || 0),
      subtotal() { return this.product() ? this.quantity() * this.unit() : 0; },
      row
    };
    select.addEventListener("change", () => {
      const p = line.product();
      price.value = p ? (mode === "sale" ? p.selling_price : (p.purchase_price || "")) : "";
      recalc();
    });
    qty.addEventListener("input", recalc);
    price.addEventListener("input", recalc);
    remove.addEventListener("click", () => {
      if (lines.length === 1) return;
      lines.splice(lines.indexOf(line), 1);
      row.remove();
      recalc();
    });
    lines.push(line);
    list.append(row);
  }
  addLine();

  return {
    el: h("div", null,
      list,
      h("button", { type: "button", class: "btn small", onclick: addLine }, "+ Add another item"),
      h("div", { class: "total-bar" }, h("span", null, "Total"), totalEl)),
    items() {
      const chosen = lines.filter(l => l.product());
      if (!chosen.length) throw new Error("Add at least one product.");
      return chosen.map(l => {
        if (!(l.quantity() >= 1) || !Number.isInteger(l.quantity())) throw new Error("Quantities must be whole numbers of 1 or more.");
        const item = { product_id: l.product().product_id, quantity: l.quantity() };
        if (mode === "purchase") {
          if (!(l.unit() >= 0) || l.unit() === 0) throw new Error("Enter a unit cost for every item.");
          item.unit_cost = l.unit();
        }
        return item;
      });
    }
  };
}

function paymentModal({ title, path, balance, onDone }) {
  const fields = [
    { name: "amount", label: "Amount", type: "number", required: true, min: "0.01", step: "0.01", value: balance > 0 ? balance : "" },
    { name: "payment_method", label: "Method", type: "select", options: PAYMENT_METHODS },
    { name: "reference_number", label: "Reference (optional)" },
    { name: "notes", label: "Notes (optional)", type: "textarea", full: true }
  ];
  const form = buildForm(fields);
  openModal({
    title,
    body: h("div", null, balance > 0 ? h("p", { class: "muted" }, "Balance due: " + money(balance)) : null, form.el),
    actions: [{
      label: "Record payment", tone: "primary",
      onClick: async () => {
        if (!form.validate()) return false;
        await api(biz(path), { method: "POST", body: cleanPayload(form.values(), fields, false) });
        toast("Payment recorded");
        onDone();
      }
    }]
  });
}

const paymentsTable = rows => dataTable([
  { label: "Date", render: r => fmtDateTime(r.payment_date) },
  { label: "Method", key: "payment_method" },
  { label: "Reference", key: "reference_number" },
  { label: "Amount", num: true, render: r => money(r.amount) }
], rows, { empty: { title: "No payments recorded" } });

const itemsTable = (rows, costKey) => dataTable([
  { label: "Product", render: r => r.product_name || ("#" + r.product_id) },
  { label: "Qty", num: true, render: r => whole(r.quantity) },
  { label: "Unit", num: true, render: r => money(r[costKey]) },
  { label: "Subtotal", num: true, render: r => money(r.subtotal ?? r.quantity * r[costKey]) }
], rows, { empty: { title: "No items" } });

/* ---------------------------------------------------------
   Sales
   --------------------------------------------------------- */
function saleBalance(sale, payments) {
  if (sale.balance_due !== undefined) return Number(sale.balance_due);
  if (sale.balance !== undefined) return Number(sale.balance);
  const paid = sale.amount_paid !== undefined
    ? Number(sale.amount_paid)
    : payments.reduce((s, p) => s + Number(p.amount || 0), 0);
  return Math.max(Number(sale.total_amount || 0) - paid, 0);
}

async function saleDetail(saleId, reload) {
  openModal({ title: "Sale #" + saleId, large: true, body: skeleton() });
  try {
    const [saleData, payData] = await Promise.all([
      api(biz("/sales/" + saleId)),
      api(biz("/sales/" + saleId + "/payments")).catch(() => ({}))
    ]);
    const sale = saleData.sale || saleData;
    const items = sale.items || saleData.items || [];
    const payments = listFrom(payData, "payments");
    const balance = saleBalance(sale, payments);
    const voided = !!sale.is_voided;

    const actions = [];
    if (!voided && balance > 0) {
      actions.push({
        label: "Record payment", tone: "primary",
        onClick: () => {
          closeModal();
          paymentModal({ title: "Payment for sale #" + saleId, path: "/sales/" + saleId + "/payments", balance, onDone: reload });
          return false;
        }
      });
    }
    if (!voided && can("management")) {
      actions.push({
        label: "Void sale", tone: "danger",
        onClick: () => {
          closeModal();
          const reason = buildForm([{ name: "reason", label: "Reason", required: true, full: true, value: "Sale cancelled" }]);
          openModal({
            title: "Void sale #" + saleId, body: h("div", null, h("p", { class: "muted" }, "Stock is returned and the sale is excluded from totals."), reason.el),
            actions: [{
              label: "Void sale", tone: "danger solid",
              onClick: async () => {
                if (!reason.validate()) return false;
                await api(biz("/sales/" + saleId + "/void"), { method: "POST", body: reason.values() });
                toast("Sale voided");
                reload();
              }
            }]
          });
          return false;
        }
      });
    }

    openModal({
      title: "Sale #" + saleId, large: true, actions,
      closeLabel: "Close",
      body: h("div", null,
        kv([
          ["Date", fmtDateTime(sale.sale_date)],
          ["Customer", sale.customer_name || "Walk-in"],
          ["Total", money(sale.total_amount)],
          ["Balance due", money(balance)],
          ["Status", voided ? badge("voided", "bad") : badge(sale.payment_status, statusTone(sale.payment_status))],
          ["Method", sale.payment_method]
        ]),
        voided && sale.void_reason ? h("p", { class: "muted" }, "Void reason: " + sale.void_reason) : null,
        h("h2", { class: "card-title", style: "padding:0 0 8px" }, "Items"),
        itemsTable(items, "unit_price"),
        h("h2", { class: "card-title", style: "padding:16px 0 8px" }, "Payments"),
        paymentsTable(payments))
    });
  } catch (e) { closeModal(); fail(e); }
}

async function newSaleModal(reload) {
  const [products, customers] = await Promise.all([loadLookup("/products", "products"), loadLookup("/customers", "customers")]);
  const sellable = products.filter(p => Number(p.quantity_in_stock) > 0);
  if (!sellable.length) { toast("No products in stock. Add stock before recording a sale.", "error"); return; }

  const editor = lineItemEditor(sellable, "sale");
  const fields = [
    { name: "customer_id", label: "Customer", type: "select", options: [{ value: "", label: "Walk-in customer" }]
      .concat(customers.map(c => ({ value: c.customer_id, label: c.full_name }))) },
    { name: "payment_status", label: "Payment", type: "select", options: [
      { value: "paid", label: "Paid in full" }, { value: "unpaid", label: "Pay later (credit)" }] },
    { name: "payment_method", label: "Payment method", type: "select", options: PAYMENT_METHODS },
    { name: "notes", label: "Notes", full: true }
  ];
  const form = buildForm(fields);
  openModal({
    title: "New sale", large: true,
    body: h("div", null, h("h2", { class: "card-title", style: "padding:0 0 10px" }, "Items"), editor.el, h("div", { style: "height:14px" }), form.el),
    actions: [{
      label: "Record sale", tone: "primary",
      onClick: async () => {
        const items = editor.items();
        const values = form.values();
        const body = { items, payment_status: values.payment_status, payment_method: values.payment_method };
        if (values.customer_id) body.customer_id = Number(values.customer_id);
        if (values.notes) body.notes = values.notes;
        await api(biz("/sales"), { method: "POST", body });
        toast("Sale recorded");
        reload();
      }
    }]
  });
}

async function salesPage(view) {
  let rows = [];
  let term = "";
  let customers = {};
  const holder = h("div", { class: "card" });

  function paint() {
    const decorated = rows.map(r => ({ ...r, _customer: r.customer_name || customers[r.customer_id] || "Walk-in" }));
    const visible = decorated.filter(r => matches(r, ["sale_id", "_customer", "payment_status", "payment_method"], term));
    holder.replaceChildren(dataTable([
      { label: "Sale", render: r => h("strong", null, "#" + r.sale_id) },
      { label: "Date", render: r => fmtDateTime(r.sale_date) },
      { label: "Customer", key: "_customer" },
      { label: "Method", key: "payment_method" },
      { label: "Status", render: r => (r.is_voided ? badge("voided", "bad") : badge(r.payment_status, statusTone(r.payment_status))) },
      { label: "Total", num: true, render: r => money(r.total_amount) }
    ], visible, {
      onRow: r => saleDetail(r.sale_id, load),
      empty: { title: "No sales yet", text: "Record your first sale with the New sale button." }
    }));
  }

  async function load() {
    holder.replaceChildren(skeleton());
    try {
      const [data, customerRows] = await Promise.all([api(biz("/sales")), loadLookup("/customers", "customers")]);
      customers = Object.fromEntries(customerRows.map(c => [c.customer_id, c.full_name]));
      rows = listFrom(data, "sales");
      paint();
    } catch (e) {
      holder.replaceChildren(h("div", { class: "empty" }, h("strong", null, "Could not load sales"), e.message));
    }
  }

  view.append(
    pageToolbar({
      onSearch: v => { term = v; paint(); },
      buttons: [h("button", { class: "btn primary", type: "button", onclick: () => newSaleModal(load) }, "+ New sale")]
    }),
    holder
  );
  await load();
}

/* ---------------------------------------------------------
   Purchases
   --------------------------------------------------------- */
async function purchaseDetail(id, reload) {
  openModal({ title: "Purchase #" + id, large: true, body: skeleton() });
  try {
    const [data, payData] = await Promise.all([
      api(biz("/purchases/" + id)),
      api(biz("/purchases/" + id + "/payments")).catch(() => ({}))
    ]);
    const p = data.purchase || data;
    const items = p.items || data.items || [];
    const payments = listFrom(payData, "payments");
    const paid = Number(p.amount_paid ?? payments.reduce((s, x) => s + Number(x.amount || 0), 0));
    const balance = Math.max(Number(p.total_amount || 0) - paid, 0);
    const status = p.purchase_status;

    const act = (label, path, tone, message, done) => ({
      label, tone,
      onClick: () => {
        closeModal();
        confirmAction({
          title: label, message, label, tone: tone === "danger" ? "danger solid" : "primary",
          onConfirm: async () => { await api(biz(path), { method: "POST" }); toast(done); reload(); }
        });
        return false;
      }
    });
    const actions = [];
    if (status === "pending") {
      actions.push(act("Receive stock", "/purchases/" + id + "/receive", "primary",
        "Mark this purchase as received and add the items to stock?", "Stock received"));
      actions.push(act("Cancel purchase", "/purchases/" + id + "/cancel", "danger",
        "Cancel this purchase order?", "Purchase cancelled"));
    }
    if (status !== "cancelled" && balance > 0) {
      actions.push({
        label: "Record payment",
        onClick: () => {
          closeModal();
          paymentModal({ title: "Payment for purchase #" + id, path: "/purchases/" + id + "/payments", balance, onDone: reload });
          return false;
        }
      });
    }

    openModal({
      title: "Purchase #" + id, large: true, actions, closeLabel: "Close",
      body: h("div", null,
        kv([
          ["Date", fmtDate(p.purchase_date)],
          ["Supplier", p.supplier_name || "—"],
          ["Total", money(p.total_amount)],
          ["Paid", money(paid)],
          ["Balance", money(balance)],
          ["Status", badge(status, statusTone(status))]
        ]),
        h("h2", { class: "card-title", style: "padding:0 0 8px" }, "Items"),
        itemsTable(items, "unit_cost"),
        h("h2", { class: "card-title", style: "padding:16px 0 8px" }, "Payments"),
        paymentsTable(payments))
    });
  } catch (e) { closeModal(); fail(e); }
}

async function newPurchaseModal(reload) {
  const [products, suppliers] = await Promise.all([loadLookup("/products", "products"), loadLookup("/suppliers", "suppliers")]);
  if (!products.length) { toast("Add products first, then order stock.", "error"); return; }
  const editor = lineItemEditor(products, "purchase");
  const fields = [
    { name: "supplier_id", label: "Supplier", type: "select", options: [{ value: "", label: "No supplier" }]
      .concat(suppliers.map(s => ({ value: s.supplier_id, label: s.supplier_name }))) },
    { name: "purchase_date", label: "Date", type: "date", value: today() },
    { name: "amount_paid", label: "Paid now (optional)", type: "number", min: "0", step: "0.01" },
    { name: "payment_method", label: "Payment method", type: "select", options: PAYMENT_METHODS },
    { name: "notes", label: "Notes", full: true }
  ];
  const form = buildForm(fields);
  openModal({
    title: "New purchase", large: true,
    body: h("div", null, h("h2", { class: "card-title", style: "padding:0 0 10px" }, "Items"), editor.el, h("div", { style: "height:14px" }), form.el),
    actions: [{
      label: "Save purchase", tone: "primary",
      onClick: async () => {
        const items = editor.items();
        const values = form.values();
        const body = { items, purchase_date: values.purchase_date, payment_method: values.payment_method };
        if (values.supplier_id) body.supplier_id = Number(values.supplier_id);
        if (values.amount_paid) body.amount_paid = values.amount_paid;
        if (values.notes) body.notes = values.notes;
        await api(biz("/purchases"), { method: "POST", body });
        toast("Purchase saved");
        reload();
      }
    }]
  });
}

async function purchasesPage(view) {
  let rows = [];
  let term = "";
  let suppliers = {};
  const holder = h("div", { class: "card" });

  function paint() {
    const decorated = rows.map(r => ({ ...r, _supplier: r.supplier_name || suppliers[r.supplier_id] || "—" }));
    const visible = decorated.filter(r => matches(r, ["purchase_id", "_supplier", "purchase_status"], term));
    holder.replaceChildren(dataTable([
      { label: "Purchase", render: r => h("strong", null, "#" + r.purchase_id) },
      { label: "Date", render: r => fmtDate(r.purchase_date) },
      { label: "Supplier", key: "_supplier" },
      { label: "Status", render: r => badge(r.purchase_status, statusTone(r.purchase_status)) },
      { label: "Paid", num: true, render: r => money(r.amount_paid) },
      { label: "Total", num: true, render: r => money(r.total_amount) }
    ], visible, {
      onRow: r => purchaseDetail(r.purchase_id, load),
      empty: { title: "No purchases yet", text: "Record stock you order from suppliers." }
    }));
  }

  async function load() {
    holder.replaceChildren(skeleton());
    try {
      const [data, supplierRows] = await Promise.all([api(biz("/purchases")), loadLookup("/suppliers", "suppliers")]);
      suppliers = Object.fromEntries(supplierRows.map(s => [s.supplier_id, s.supplier_name]));
      rows = listFrom(data, "purchases");
      paint();
    } catch (e) {
      holder.replaceChildren(h("div", { class: "empty" }, h("strong", null, "Could not load purchases"), e.message));
    }
  }

  view.append(
    pageToolbar({
      onSearch: v => { term = v; paint(); },
      buttons: [h("button", { class: "btn primary", type: "button", onclick: () => newPurchaseModal(load) }, "+ New purchase")]
    }),
    holder
  );
  await load();
}

/* ---------------------------------------------------------
   Employees
   --------------------------------------------------------- */
const ACCESS_ROLES = [
  { value: "staff", label: "Staff" }, { value: "manager", label: "Manager" },
  { value: "hr", label: "HR" }, { value: "admin", label: "Admin" }
];

async function employeesPage(view) {
  let rows = [];
  let term = "";
  const holder = h("div", { class: "card" });
  const writable = can("hr");

  function openForm(row) {
    const accessOptions = role() === "owner" ? ACCESS_ROLES : ACCESS_ROLES.filter(r => r.value !== "admin");
    const fields = [
      { name: "full_name", label: "Full name", required: true, value: row && row.full_name, full: true },
      ...(row ? [] : [
        { name: "email", label: "Login email", type: "email", required: true },
        { name: "temporary_password", label: "Temporary password", type: "text", required: true,
          hint: "At least 8 characters. The employee must change it at first sign-in." },
        { name: "access_role", label: "Access level", type: "select", options: accessOptions }
      ]),
      { name: "job_title", label: "Job title", value: row && row.job_title },
      { name: "phone", label: "Phone", type: "tel", value: row && row.phone },
      { name: "salary", label: "Monthly salary", type: "number", min: "0", step: "0.01", value: row ? row.salary : 0 },
      { name: "date_joined", label: "Date joined", type: "date", value: (row && String(row.date_joined || "").slice(0, 10)) || today() }
    ];
    const form = buildForm(fields);
    openModal({
      title: row ? "Edit employee" : "Add employee",
      body: form.el,
      actions: [{
        label: row ? "Save changes" : "Create employee", tone: "primary",
        onClick: async () => {
          if (!form.validate()) return false;
          const payload = cleanPayload(form.values(), fields, !!row);
          if (row) await api(biz("/employees/" + row.employee_id), { method: "PUT", body: payload });
          else await api(biz("/employees"), { method: "POST", body: payload });
          toast("Employee saved");
          load();
        }
      }]
    });
  }

  function toggle(row) {
    const next = row.employment_status === "active" ? "deactivate" : "activate";
    confirmAction({
      title: titleCase(next) + " employee",
      message: titleCase(next) + " " + row.full_name + "?",
      label: titleCase(next),
      tone: next === "deactivate" ? "danger solid" : "primary",
      onConfirm: async () => { await api(biz("/employees/" + row.employee_id + "/" + next), { method: "POST" }); toast("Updated"); load(); }
    });
  }

  function paint() {
    const visible = rows.filter(r => matches(r, ["full_name", "job_title", "email", "phone", "login_email"], term));
    holder.replaceChildren(dataTable([
      { label: "Employee", render: r => h("div", null, h("strong", null, r.full_name), r.job_title ? h("div", { class: "muted" }, r.job_title) : null) },
      { label: "Contact", render: r => r.login_email || r.email || r.phone || "—" },
      { label: "Access", render: r => (r.has_login ? badge(r.login_role || "member", "info") : badge("no login")) },
      { label: "Status", render: r => badge(r.employment_status, statusTone(r.employment_status)) },
      { label: "Salary", num: true, render: r => money(r.salary) }
    ], visible, {
      empty: { title: "No employees yet", text: "Add staff to give them access and run payroll." },
      actions: r => (writable ? [
        actionButton("Edit", () => openForm(r)),
        actionButton(r.employment_status === "active" ? "Deactivate" : "Activate", () => toggle(r),
          r.employment_status === "active" ? "danger" : "")
      ] : [])
    }));
  }

  async function load() {
    holder.replaceChildren(skeleton());
    try {
      rows = listFrom(await api(biz("/employees")), "employees");
      paint();
    } catch (e) {
      holder.replaceChildren(h("div", { class: "empty" }, h("strong", null, "Could not load employees"), e.message));
    }
  }

  view.append(
    pageToolbar({
      onSearch: v => { term = v; paint(); },
      buttons: [writable ? h("button", { class: "btn primary", type: "button", onclick: () => openForm(null) }, "+ Add employee") : null]
    }),
    holder
  );
  await load();
}

/* ---------------------------------------------------------
   Payroll
   --------------------------------------------------------- */
async function payrollDetail(id, reload) {
  openModal({ title: "Payroll #" + id, large: true, body: skeleton() });
  try {
    const [data, payData] = await Promise.all([
      api(biz("/payroll/" + id)),
      api(biz("/payroll/" + id + "/payments")).catch(() => ({}))
    ]);
    const p = data.payroll || data;
    const payments = listFrom(payData, "payments");
    const balance = Math.max(Number(p.net_salary || 0) - Number(p.amount_paid || 0), 0);
    const actions = [];
    if (p.payroll_status !== "cancelled" && balance > 0) {
      actions.push({
        label: "Record payment", tone: "primary",
        onClick: () => {
          closeModal();
          paymentModal({ title: "Salary payment · payroll #" + id, path: "/payroll/" + id + "/payments", balance, onDone: reload });
          return false;
        }
      });
    }
    if (p.payroll_status !== "cancelled" && Number(p.amount_paid || 0) === 0) {
      actions.push({
        label: "Cancel payroll", tone: "danger",
        onClick: () => {
          closeModal();
          confirmAction({
            title: "Cancel payroll", message: "Cancel this payroll record?", label: "Cancel payroll", tone: "danger solid",
            onConfirm: async () => { await api(biz("/payroll/" + id + "/cancel"), { method: "POST" }); toast("Payroll cancelled"); reload(); }
          });
          return false;
        }
      });
    }
    openModal({
      title: "Payroll #" + id, large: true, actions, closeLabel: "Close",
      body: h("div", null,
        kv([
          ["Employee", p.employee_name || p.full_name || ("#" + p.employee_id)],
          ["Period", fmtDate(p.pay_period_start) + " – " + fmtDate(p.pay_period_end)],
          ["Basic salary", money(p.basic_salary)],
          ["Allowances", money(p.allowances)],
          ["Deductions", money(p.deductions)],
          ["Net salary", money(p.net_salary)],
          ["Paid", money(p.amount_paid)],
          ["Status", badge(p.payroll_status === "cancelled" ? "cancelled" : p.payment_status, statusTone(p.payroll_status === "cancelled" ? "cancelled" : p.payment_status))]
        ]),
        h("h2", { class: "card-title", style: "padding:0 0 8px" }, "Payments"),
        paymentsTable(payments))
    });
  } catch (e) { closeModal(); fail(e); }
}

async function payrollPage(view) {
  let rows = [];
  let term = "";
  let names = {};
  const holder = h("div", { class: "card" });

  function paint() {
    const decorated = rows.map(r => ({ ...r, _name: r.employee_name || r.full_name || names[r.employee_id] || ("#" + r.employee_id) }));
    const visible = decorated.filter(r => matches(r, ["_name", "payment_status", "payroll_status"], term));
    holder.replaceChildren(dataTable([
      { label: "Employee", render: r => h("strong", null, r._name) },
      { label: "Period", render: r => fmtDate(r.pay_period_start) + " – " + fmtDate(r.pay_period_end) },
      { label: "Status", render: r => (r.payroll_status === "cancelled" ? badge("cancelled", "bad") : badge(r.payment_status, statusTone(r.payment_status))) },
      { label: "Paid", num: true, render: r => money(r.amount_paid) },
      { label: "Net salary", num: true, render: r => money(r.net_salary) }
    ], visible, {
      onRow: r => payrollDetail(r.payroll_id, load),
      empty: { title: "No payroll records", text: "Create a payroll entry for an employee and pay period." }
    }));
  }

  async function load() {
    holder.replaceChildren(skeleton());
    try {
      const [data, employeeRows] = await Promise.all([api(biz("/payroll")), loadLookup("/employees", "employees")]);
      names = Object.fromEntries(employeeRows.map(e => [e.employee_id, e.full_name]));
      rows = listFrom(data, "payrolls").length ? listFrom(data, "payrolls") : listFrom(data, "payroll");
      paint();
    } catch (e) {
      holder.replaceChildren(h("div", { class: "empty" }, h("strong", null, "Could not load payroll"), e.message));
    }
  }

  async function openCreate() {
    const employees = (await loadLookup("/employees", "employees")).filter(e => e.employment_status === "active");
    if (!employees.length) { toast("Add an active employee first.", "error"); return; }
    const now = new Date();
    const first = new Date(now.getFullYear(), now.getMonth(), 1).toISOString().slice(0, 10);
    const last = new Date(now.getFullYear(), now.getMonth() + 1, 0).toISOString().slice(0, 10);
    const fields = [
      { name: "employee_id", label: "Employee", type: "select", full: true,
        options: employees.map(e => ({ value: e.employee_id, label: e.full_name + " · " + money(e.salary) })) },
      { name: "pay_period_start", label: "Period start", type: "date", required: true, value: first },
      { name: "pay_period_end", label: "Period end", type: "date", required: true, value: last },
      { name: "allowances", label: "Allowances", type: "number", min: "0", step: "0.01", value: 0 },
      { name: "deductions", label: "Deductions", type: "number", min: "0", step: "0.01", value: 0 }
    ];
    const form = buildForm(fields);
    openModal({
      title: "Create payroll", body: h("div", null, h("p", { class: "muted" }, "Basic salary is taken from the employee record."), form.el),
      actions: [{
        label: "Create payroll", tone: "primary",
        onClick: async () => {
          if (!form.validate()) return false;
          const body = cleanPayload(form.values(), fields, false);
          body.employee_id = Number(body.employee_id);
          await api(biz("/payroll"), { method: "POST", body });
          toast("Payroll created");
          load();
        }
      }]
    });
  }

  view.append(
    pageToolbar({
      onSearch: v => { term = v; paint(); },
      buttons: [h("button", { class: "btn primary", type: "button", onclick: openCreate }, "+ Create payroll")]
    }),
    holder
  );
  await load();
}

/* ---------------------------------------------------------
   Reports
   --------------------------------------------------------- */
const REPORTS = [
  { value: "overview", label: "Business overview" },
  { value: "sales", label: "Sales" },
  { value: "profit-loss", label: "Profit and loss" },
  { value: "expenses", label: "Expenses" },
  { value: "inventory", label: "Inventory" },
  { value: "suppliers", label: "Suppliers" }
];

const isMoneyKey = key => /(amount|total|revenue|profit|cost|price|sales|expense|paid|balance|value|income|cogs|margin_amount|salary|payable|receivable)/i.test(key)
  && !/(count|quantity|percent|rate|number|id$)/i.test(key);

function formatReportValue(key, value) {
  if (value === null || value === undefined) return "—";
  if (typeof value === "number") return isMoneyKey(key) ? money(value) : whole(value);
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (/date|_at$/i.test(key)) return fmtDate(value);
  return String(value);
}

/** Renders any JSON report: scalars become stat cards, arrays become tables, objects recurse. */
function renderReportNode(title, node, depth = 0) {
  const section = h("div", { class: "card", style: "margin-bottom:16px" });
  if (title) section.append(h("div", { class: "card-title" }, titleCase(title)));
  if (Array.isArray(node)) {
    if (!node.length) { section.append(h("div", { class: "empty" }, "No data for this period.")); return section; }
    const keys = Object.keys(node[0]).filter(k => typeof node[0][k] !== "object" || node[0][k] === null);
    section.append(dataTable(keys.map(k => ({
      label: titleCase(k), num: typeof node[0][k] === "number",
      render: r => formatReportValue(k, r[k])
    })), node));
    return section;
  }
  const scalars = Object.entries(node).filter(([, v]) => v === null || typeof v !== "object");
  if (scalars.length) {
    section.append(h("div", { class: "card-pad" }, kv(scalars.map(([k, v]) => [titleCase(k), formatReportValue(k, v)]))));
  }
  Object.entries(node).filter(([, v]) => v !== null && typeof v === "object").forEach(([k, v]) => {
    const child = renderReportNode(k, v, depth + 1);
    child.style.margin = "0 16px 16px";
    section.append(child);
  });
  return section;
}

async function reportsPage(view) {
  const first = new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString().slice(0, 10);
  const controls = buildForm([
    { name: "report", label: "Report", type: "select", options: REPORTS },
    { name: "start_date", label: "From", type: "date", value: first },
    { name: "end_date", label: "To", type: "date", value: today() }
  ]);
  controls.el.style.gridTemplateColumns = "repeat(auto-fit, minmax(170px, 1fr))";
  const out = h("div");
  const run = h("button", { class: "btn primary", type: "button" }, "Run report");

  async function load() {
    const v = controls.values();
    out.replaceChildren(skeleton());
    run.disabled = true;
    try {
      const data = await api(biz("/reports/" + v.report), { query: { start_date: v.start_date, end_date: v.end_date } });
      const { status, ...rest } = data;
      out.replaceChildren(renderReportNode(null, rest));
    } catch (e) {
      out.replaceChildren(h("div", { class: "card" }, h("div", { class: "empty" }, h("strong", null, "Could not run report"), e.message)));
    } finally { run.disabled = false; }
  }
  run.addEventListener("click", load);

  view.append(
    h("div", { class: "card card-pad", style: "margin-bottom:16px" },
      controls.el, h("div", { class: "toolbar", style: "margin:4px 0 0" }, run,
        h("button", { class: "btn", type: "button", onclick: () => window.print() }, "Print"))),
    out
  );
  await load();
}

/* ---------------------------------------------------------
   Dashboard
   --------------------------------------------------------- */
async function dashboardPage(view) {
  view.append(skeleton());
  const data = await api(biz("/dashboard"));
  const sales = data.sales || {};
  const expenses = data.expenses || {};
  const products = data.products || {};
  const mgmt = can("management");
  const recent = data.recent_sales || [];

  const stat = (label, value) => h("div", { class: "card stat" }, h("div", { class: "label" }, label), h("div", { class: "value" }, value));

  view.replaceChildren(
    h("div", { class: "hero" },
      h("div", null, h("div", { class: "label" }, "Total sales"), h("div", { class: "value" }, money(sales.total_sales))),
      h("div", null, h("div", { class: "label" }, "Collected"), h("div", { class: "value" }, money(sales.collected_revenue))),
      h("div", null, h("div", { class: "label" }, "Owed to you"), h("div", { class: "value" }, money(sales.unpaid_sales))),
      mgmt ? h("div", null, h("div", { class: "label" }, "Cash estimate"), h("div", { class: "value" }, money(data.cash_movement_estimate))) : null
    ),
    h("div", { class: "stat-grid" },
      stat("Sales made", whole(sales.sales_count)),
      stat("Customers", whole((data.customers || {}).count)),
      stat("Products", whole(products.count)),
      stat("Low stock items", whole(products.low_stock_count)),
      mgmt ? stat("Expenses", money(expenses.total_expenses)) : null
    ),
    h("div", { class: "card" },
      h("div", { class: "card-title" }, "Recent sales"),
      dataTable([
        { label: "Sale", render: r => h("strong", null, "#" + r.sale_id) },
        { label: "Date", render: r => fmtDateTime(r.sale_date) },
        { label: "Method", key: "payment_method" },
        { label: "Status", render: r => badge(r.payment_status, statusTone(r.payment_status)) },
        { label: "Total", num: true, render: r => money(r.total_amount) }
      ], recent, {
        onRow: r => { location.hash = "#/sales"; },
        empty: { title: "No sales yet", text: "Your latest sales will appear here." }
      }))
  );
}
