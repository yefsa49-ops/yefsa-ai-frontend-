# Yefsa AI / BMY frontend

Static site, no build step. Host it on GitHub Pages.

- `index.html`, `script.js`, `style.css`: Yefsa AI chat (unchanged)
- `indexbmy.html`: BMY app shell
- `stylebmy.css`: BMY design (light and dark mode, mobile layout)
- `bmy-core.js`: session, API client, UI helpers
- `bmy-pages.js`: Dashboard, Sales, Customers, Inventory, Purchases, Suppliers, Expenses, Employees, Payroll, Reports
- `scriptbmy.js`: sign-in, business picker, app shell, platform admin

The API address is set once in `bmy-core.js` (`BMY.API`). The session keys
`bmy_auth_token` and `bmy_selected_business` are shared with the Yefsa AI chat, so keep their names.
