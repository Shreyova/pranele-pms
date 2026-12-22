<div align="center">

<h1>Pranele PMS</h1>

**Front desk, bookings, billing and housekeeping for small hotels, resorts and homestays.**

The property management system of [Pranele](https://github.com/Shreyova/Pranele), the open-source operating system for small hotels, homestays and travel operators in India. Based on [Kamra PMS](https://github.com/Kamra-PMS/kamra-pms).

</div>

## What this repository is

This is Pranele's fork of Kamra PMS, a Frappe v16 app (`kamra`) with a React, Vite and Tailwind frontend in `frontend/`, built into `kamra/public/frontend`. The Python app keeps its upstream name so that syncing with Kamra stays simple; the product people use is **Pranele PMS**, served at `/pranele`.

> **Status:** Early stage. Live with the first lodges in Karnataka since December 2026.

## What Pranele changes

- Pranele branding: the app is served at `/pranele` (old `/kamra` links redirect), with the Pranele mark, Pranele Blue on staff screens, guest emails and the booking page, and Pranele wording in account emails.
- A redesigned layout with left navigation. Every Kamra screen is kept; only layouts and menus are regrouped.
- Stronger separation between hotels on a shared site: guests, companies, travel agents and guest files stay with their own hotel, and support access is logged.
- Guest emails: booking confirmation with an online check-in link, and invoices sent when staff press Send.
- Kamra's paid offers and its update heartbeat are hidden; the "new version" banner shows only to system administrators.

Everything else comes from Kamra PMS: front desk, tape chart, folios and tax, POS, housekeeping, banquets, booking engine, channel managers and the AI assistant. Kamra's feature guide is at [kamrapms.com/docs/features](https://kamrapms.com/docs/features).

## Install

On a Frappe 16 bench:

```bash
bench get-app payments --branch version-16
bench get-app https://github.com/Shreyova/pranelle-pms --branch inbenne/redesign
bench --site your-site install-app kamra
```

Then open `/pranele`, sign in as Administrator with the password you set, and finish the setup. On a shared site with several hotels, set `kamra_strict_property_scope = 1` in the site config.

On Frappe Cloud, add this repository to the bench group on the `inbenne/redesign` branch, deploy, then install `kamra` on the site.

## Development

```bash
bench init --frappe-branch v16.50.0 frappe-bench && cd frappe-bench
bench get-app payments --branch version-16
bench get-app https://github.com/Shreyova/pranelle-pms --branch inbenne/redesign
bench new-site pms.localhost --admin-password admin
bench --site pms.localhost install-app kamra
bench serve --port 8000
cd apps/kamra/frontend && npm install && npm run dev   # hot-reload UI on :5173
```

Pull requests target `inbenne/redesign`, not `develop` or `main` (those are upstream's). More in [CONTRIBUTING.md](CONTRIBUTING.md), [AGENTS.md](AGENTS.md) and [docs-dev.md](docs-dev.md).

### Syncing with Kamra PMS

Upstream changes come in through a `sync/upstream-YYYY-MM-DD` branch, preferably from a Kamra release tag, rebuilt, checked and merged by pull request. Urgent security fixes can come in between releases.

```bash
git remote add upstream https://github.com/Kamra-PMS/kamra-pms.git
git fetch upstream --tags
```

## Contributing

Issues and pull requests are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) and follow the [code of conduct](CODE_OF_CONDUCT.md). If a bug is in Kamra PMS itself and not in Pranele's changes, please report it to [Kamra PMS](https://github.com/Kamra-PMS/kamra-pms/issues) too.

## Security

Please report security problems privately, not in a public issue. See [SECURITY.md](SECURITY.md).

## Built on

- [Kamra PMS](https://github.com/Kamra-PMS/kamra-pms)
- [Frappe Framework](https://github.com/frappe/frappe)

We are grateful to the Kamra PMS and Frappe communities for their open work. Pranele is an independent project with its own name and brand, and is not affiliated with or endorsed by Kamra PMS or Frappe. "Kamra" and the Kamra mark belong to the Kamra project; see [TRADEMARK.md](TRADEMARK.md).

## License

[Apache-2.0](license.txt), the same as Kamra PMS. Kamra's original copyright notices are kept.

## About

Pranele is built by [Shreyova](https://shreyova.com), from Western Ghats, Karnataka. We build open, fair technology for small-town India.

*Atithi devo bhava: the guest is god.*
