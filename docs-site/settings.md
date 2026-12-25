# Settings

Everything a property configures lives in **Settings** (the gear in the
side bar). Each part of Kamra has its own page, and each page says who may
change it. Every change is checked against its limits and written to the
**Activity Log** with the old and new values.

Settings opens on eight cards. Each lists its pages: click one to open it,
or **+ more** to see the rest. A name in the side menu brings its card into
view, and once you are on a page the side menu lists the others beside it. On
a phone, pick them from the list at the top of the page.

| Card | What's in it |
| --- | --- |
| **Property** | General settings, stay policies, privacy, front desk settings, finishing setup |
| **Rooms and rates** | Floors, room types, rooms, room assets, cleaning checklists, rate plans, seasons, packages, meal plans |
| **Team** | Staff and access, roles and permissions |
| **Guests and messages** | Guest requests, message channels, the email inbox |
| **Money** | Finance settings, payments, transaction and reason codes, tax ID checks and e-invoicing |
| **Modules** | Switching modules on or off, and the F&B and Events set-up |
| **Connections** | Marketplace, OTA room mappings, travel agents, AI, webhooks and the booking engine |
| **Account** | Languages, appearance, importing data, adding a property, system health |

You see only the cards you have pages in. A short-term rental lists fewer
pages: its rooms are **Units**, and what it seldom needs (floors, room types,
rate plans) is found with the filter box or the search at the top. Above the cards, **Property type**
shows whether your team gets the Rental, Hotel or Resort menu. It follows
the **Property kind** (Hotel or Short Term Rental) and the modules you run:
a hotel with F&B or Events gets the Resort menu.

## Find a setting

On the Settings home, type in **Filter settings** (or press **/**): the cards
narrow to the pages and settings that match. On any other Settings page the
same box is called **Search settings**. Pick a result and it opens the right
page and scrolls to the setting.

![Searching settings for no-show and jumping to it](/img/settings/search.gif)

## Change a setting

1. Open the page (for example **Front Desk**).
2. Change the values. Each changed setting gets an amber dot, and a bar at
   the bottom counts the unsaved changes.
3. Press **Save changes** in that bar (or **Discard**). If a value is out of range
   ("can't be above 60"), nothing is saved and the page says which one.
4. If you open another page first, Kamra asks before it drops what you changed.

A setting that isn't at its default shows **Reset to default** under it. The
(i) beside a page's or a section's name explains what it is for.

![A module settings page with its sections and the module switch](/img/settings/module-page.png)

You only see the pages your role may change. The **Changed by** line under
each page title lists those roles; Hotel Admin can change all of them.

## The pages

| Page | What's on it | Guide |
| --- | --- | --- |
| Property | Name, legal name, short code (numbers allowance vouchers; changing it starts a new series, invoice numbers are not affected), logo, country (which selects the tax and invoicing pack), currency, time zone, address, tax registration number, invoice footer (your own lines under the tax note on every invoice, such as a company's CIN and bank details for transfers) | [Country setup](/country-setup) |
| Stay policies | Check-in and check-out times, minimum stay, free cancellation window, cancellation, no-show and early departure charges, deposits | [Reservations](/reservations) |
| Privacy & data | How long guest data and messages are kept, the privacy contact | |
| Front Desk | Arrivals, guest messages, guest alerts (WhatsApp room charge messages), messages after the stay, holds, no-shows and the day view | [Front desk](/front-desk) |
| Housekeeping | Task deadlines, room turnover and laundry pricing | [Housekeeping](/housekeeping) |
| Operations | Guest request deadlines by priority | [Operations](/operations) |
| F&B | Auto-accept KOT, void slips, table reservation window, kitchen printers, POS speed check | [F&B](/fnb#settings) |
| Banquets & Groups | Quotation margins, payment milestones, follow-ups | [Banquets](/banquets) |
| Revenue | How far the house may oversell, demand pricing | [Revenue](/revenue) |
| Finance | Room tax, fees, cashier controls (PIN, cash refund limits) | [Billing](/billing) |
| Booking Engine | The public `/book` page: on or off, instant or request to book, how guests pay | [Booking engine](/booking-engine) |

Pages for the parts of Kamra you can switch off (Housekeeping, Operations,
F&B, Banquets, Revenue, Booking Engine…) have a **Module on** switch at the
top. Only Hotel Admin can switch modules. A module that's off disappears
from the side bar for everyone, and its tools are hidden from AI agents.

## Add staff and give access

**Settings → Staff & access** lists everyone who can sign in, with their
roles and the properties they can reach.

![Staff & access: each person's roles and property access](/img/settings/staff.png)

1. Press **Add staff**.
2. Enter their **Full name** and **Email** (they sign in with it), and
   their **Job title** if you like (pick a suggestion such as Duty Manager
   or type your own). It is printed on the allowance vouchers they approve.
3. Tick their **Roles**. Each role says what it opens.
4. Choose **Property access**: all properties (including ones added
   later), or only some.
5. Leave **Email them a link to set a password** on to send an invite, or
   turn it off and share access yourself.

![The Add staff panel with the role descriptions](/img/settings/add-staff.png)

To change someone later, press **Manage** on their row. From there you can
change roles and properties, **Reset cashier PIN**, or **Deactivate** them.
Deactivated staff can't sign in, and their history stays. You can't change
your own access (on your own row you can change only your name and job
title), and only IT can change an IT administrator.

## What each role can do

**Settings → Roles & permissions** shows which apps each role opens and
which settings pages it may change. Every screen, API call and AI tool
checks the role's permissions on the server. IT can create roles and
change what each role may do in Desk (Role Permission Manager): see
[Roles and access](/roles-and-access).

| Role | Day to day |
| --- | --- |
| Hotel Admin | Runs the property: every app, all settings, staff and access |
| Front Desk | Bookings, check-in and out, guests, folios, the cashier till |
| Revenue Manager | Rates, seasons, guardrails, channels, the booking engine, banquet sales |
| Finance | Billing, ledgers, night audit, exports, tax and cashier controls |
| Night Auditor | Night Audit: arrivals, departures, closing tills, the audit pack |
| F&B Manager | Outlets, the menu, waiters and tables, the kitchen display, F&B reports and settings, approving POS voids. No folios, till or finance |
| Housekeeping Supervisor | The Housekeeping Board, inspections, task deadlines, laundry pricing |
| Housekeeping | Their own tasks, room status, lost & found, usually on the phone app |

IT (System Manager) also manages developer keys and adds properties.

## Switch modules off

**Settings → Modules** lists every module with its switch, so you can turn
off what this property doesn't run (a guesthouse with no restaurant turns
F&B off). Its apps leave the launcher, search and the AI agent's tools for
everyone. Front Desk and Admin are always on. Nothing is deleted;
switching a module back on brings it back as it was.

![Settings → Modules](/img/settings/modules.png)

## Integrations

- **Payments**: the gateway used for payment links (advances, deposits,
  folio settlement). Which gateways are offered depends on the country
  pack. See [Billing](/billing).

  ![Payments settings](/img/settings/payments.png)

- **AI assistant**: bring your own AI key (any OpenAI-compatible service)
  for **Kamra Agent** in the console. Guest contact and ID fields are
  removed before anything is sent to the model.

  ![AI assistant settings: provider, model and key](/img/settings/ai.png)

- **AI access (MCP)** (under Access): who may connect Claude, ChatGPT or
  another MCP client (No access, MCP Read or MCP Manage, per person),
  whether AI access is on here, **Block write tools**, single blocked
  tools, the connected clients with **Disconnect**, and extra OAuth
  sign-in addresses (IT only). See
  [Who can use MCP](/ai-and-mcp#who-can-use-mcp).

  ![AI access (MCP): the property switches, each person's MCP role, connected clients and blocked tools](/img/settings/ai-access.png)
- **ZATCA e-invoicing**: shown for Saudi Arabia only. See
  [Country setup](/country-setup).

## Languages

**Settings → Languages** lists every language Kamra ships. Switch off
the ones this site does not use. Sign-in, the staff app, the booking
page and self check-in then offer only the ones left on. English stays
on. Hotel Admin only.

The choice is for the whole site, not one property. A language you
switch off is kept: a browser that had it selected comes back to it if
you switch it on again. Until then the staff app uses English. Guests
fall back to the property's booking language when that one is still on,
then to English. A language added in a later release is on until you
switch it off.

## Appearance

**Settings → Appearance** sets the theme (light, dark or follow the
system) and the language for this browser only. The list is the
languages switched on under **Settings → Languages**. A right-to-left
language, such as Arabic, flips the layout.

![Appearance: theme and language](/img/settings/appearance.png)

**Your hotel's name and logo** show at the top of the sidebar and in the
browser tab, with Kamra PMS beneath, once they are set in Frappe's
**Website Settings** (`/app/website-settings`: **App Name** and **App
Logo**; the logo can also come from **Navbar Settings**). Until then the
sidebar shows the Kamra logo.

## Good to know

- Settings are per property. With several properties, switch property at
  the top of the screen before changing them.
- Nothing else writes these values: the night audit, booking engine and
  POS all read the same settings, so a change takes effect at once.
- The Activity Log (**Admin → Activity Log**) shows who changed which
  setting, when, from what to what.
- To see who signed in to Kamra and when, pick **Staff sign-ins** in the
  Activity Log's filter. It lists sign-ins, sign-outs and failed sign-ins
  for this property's staff. Hotel Admin, Finance and IT only.

## For developers

Pages and values come from one registry in `kamra/settings.py`
(`settings_schema`, `save_settings`); code reads a value with
`get_setting(property, key)`. Staff and roles are in `kamra/staff.py`. See
the [API reference](/api-reference).
