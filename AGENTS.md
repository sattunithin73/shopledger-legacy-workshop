# Repository Guidelines

## Stack

ShopLedger uses Node.js, CommonJS, Express 4, and `body-parser` for JSON requests. The browser UI uses plain HTML, CSS, and JavaScript. The app persists shop records in `data/db.json`.

## Module Map

- `server.js` serves the browser UI, mounts the API routers, and exposes the printable invoice. `config.js` holds shop settings, GST rates, and coupon rules.
- `routes/` contains the product, order, customer, and reporting endpoints.
- `lib/` contains order, inventory, pricing, GST, coupon, khata, invoice, reporting, date, and storage logic.
- `public/` contains the browser UI. `data/db.json` is the app's working data file.

## Commands

- `npm install` installs the existing dependencies.
- `npm start` starts the app on port 3000 by default. Set `PORT` to use another port. There is no build step.
- `npm test` is a placeholder that exits with an error. The repo has no configured test runner.

## Contributor Rules

- Write characterization tests that capture current behaviour before changing it.
- Limit implementation changes to the module named in the ticket.
- Keep tests isolated from `data/db.json`. Tests must never read or write it. Use in-memory fixtures or temporary test data.
- Add no dependencies, including development dependencies.
