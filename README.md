<img src="icon.png" alt="" width="110" align="right">

# Notification Center

***English** · [Deutsch](README.de.md)*

A central, local notification and event system for Home Assistant: it watches the entities you choose, turns them into state-bound notifications, keeps a durable history, and gives automations an API of their own.

[![Release](https://img.shields.io/github/v/release/DaFlouw/notification_center?style=for-the-badge)](https://github.com/DaFlouw/notification_center/releases) [![Stars](https://img.shields.io/github/stars/DaFlouw/notification_center?style=for-the-badge)](https://github.com/DaFlouw/notification_center/stargazers) [![Last commit](https://img.shields.io/github/last-commit/DaFlouw/notification_center?style=for-the-badge)](https://github.com/DaFlouw/notification_center/commits/main) [![HACS](https://img.shields.io/badge/HACS-Custom-41BDF5?style=for-the-badge&logo=home-assistant)](https://hacs.xyz/) [![Home Assistant](https://img.shields.io/badge/Home%20Assistant-2026.8%2B-41BDF5?style=for-the-badge&logo=home-assistant)](https://www.home-assistant.io/) [![License](https://img.shields.io/github/license/DaFlouw/notification_center?style=for-the-badge)](LICENSE)

![The Notification Center dashboard](docs/img/dashboard.png)

It works entirely on data from your local Home Assistant instance: no external data sources, no cloud, no external database.

## Contents

**[`Installation`](#installation)**  **[`Setup`](#setup)**  **[`The panel`](#the-panel)**  **[`Rules`](#rules)**  **[`Rule groups`](#rule-groups)**  **[`Lovelace card`](#lovelace-card)**  **[`Automation API`](#automation-api)**  **[`HA system messages`](#ha-system-messages)**  **[`Entities`](#entities)**  **[`Settings`](#settings)**  **[`How it works`](#how-it-works)**  **[`Languages`](#languages)**  **[`Transparency`](#transparency)**  **[`License`](#license)**

---

## Installation

**Minimum supported Home Assistant version:** 2026.8.0

<details>

<summary>With HACS (recommended)</summary>

<br>

This is how updates reach you, through the Home Assistant Community Store. Every version tag creates a GitHub release automatically, and HACS follows it.

1. If HACS is not installed yet, follow the guide at [hacs.xyz](https://hacs.xyz/docs/use/download/download/)
2. Open **HACS** in the sidebar
3. Top right, the three dots, then **Custom repositories** — or use the blue button below right away
4. Enter `DaFlouw/notification_center`, category **Integration**, then **Add**
5. Search for *Notification Center* and click **Download**
6. **Restart** Home Assistant
7. Continue at [Setup](#setup)

</details>

<details>

<summary>Without HACS</summary>

<br>

1. Download the [latest release](https://github.com/DaFlouw/notification_center/releases/latest) as a ZIP
2. Copy the folder `custom_components/notification_center` from it into `<config>/custom_components/`, so that `<config>/custom_components/notification_center/manifest.json` exists
3. **Restart** Home Assistant
4. Continue at [Setup](#setup)

To update, replace the folder and restart again. Configuration and history live outside that folder and are kept.

</details>

<br>

[![Open Notification Center in the Home Assistant Community Store (HACS)](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=DaFlouw&repository=notification_center&category=integration)

<br>

> [!IMPORTANT]
> Reloading the integration after an update is **not** enough. Home Assistant keeps running the Python code it already loaded until it restarts. The version shown in the panel tells you which one is really running.

---

## Setup

After the restart, go to *Settings → Devices & Services → Add integration* and pick **Notification Center**. There is exactly one instance per installation.

[![Add Notification Center to Home Assistant](https://my.home-assistant.io/badges/config_flow_start.svg)](https://my.home-assistant.io/redirect/config_flow_start/?domain=notification_center)

**Notification Center** then appears in the sidebar. On first use a short assistant leads into Discovery; it can be skipped and will not come back.

---

## The panel

Four areas, reachable through the tabs at the top.

### Dashboard

Shows **active** notifications only. Four tiles at the top give the overview and double as the filter: click *Alarms* and only alarms remain, click again and everything is back; the fourth tile leads to today's events. Below, the notifications are grouped by urgency, each with its text, its room, the time it started and how long it has been running. Every urgency has its own colour and its own shape, so it can be told apart at a glance. A notification with a linked entity is clickable and opens its more-info dialog.

The version of the integration is shown here and only here, small at the foot of the page; next to it, *Settings* leads to the integration's page in Home Assistant.

![Dashboard](docs/img/dashboard.png)

Every notification can be **deactivated** — ticked off by hand, without waiting for its condition. It leaves the dashboard, stays in the history marked as deactivated, and can be reactivated from there. While its condition holds without interruption it does not come back by itself; once the condition clears and applies again, it reports as the new event it is.

### History

Active and closed events, newest first and grouped by day. What is still running is tinted, so it stands out while skimming. Filtering by type, source, period and area, as well as full-text search, run in the backend rather than in the browser. You choose how many entries a page holds: 50, 100 or 200.

![History](docs/img/historie.png)

A deactivated entry is marked as such and carries **Reactivate**, which continues the same record: same start, no second entry in the log, and the duration keeps counting from the original start. If the condition has ceased in the meantime, the notification ends again straight away — there is no notification without a condition.

Active notifications carry no delete cross: a record of a running notification is not something to throw away. Deactivate it first, or wait for its condition.

### Rules

Every rule you have, by floor and room. Each rule shows its condition as building blocks — *State is **on***, *longer than **15 min***, *and not Alex · State is **home*** — and whether it is reporting right now. Anything without an area collects at the end.

The page is built to stay usable as the number of rules grows:

- What is reporting right now is pinned to the top.
- Floors fold away and say, while folded, how many rules they hold and whether one of them is reporting. With more than 24 rules, floors with nothing to report start folded.
- The dense list shows one line per rule, with every room as its own field; it becomes the default above 24 rules and can be switched at any time. A room with nine or more rules shows its first six and offers the rest behind *Show n more*; whatever is reporting is never hidden, and nothing is cut while you search or filter.
- Search covers entity, room, condition and message text; filters narrow by type, to combined rules or to switched-off ones. Grouping by type instead of by floor is one click away.

View, grouping and what is folded are remembered per browser.

At the very bottom, if there are any, sits **Adopted, but without a rule**: entities that are watched but never report anything. From there you create their first rule or take the entity out again.

![Rule overview](docs/img/regeln.png)

**Edit** leads into the editor, a page of its own. At the top it shows the rule as a flow — the conditions with their value right now, the waiting time, the notification — and says whether it applies at this moment. Below are three steps: *When should it report?*, *How long does it have to last?*, *What should appear?* States, waiting time and type are picked by click; states are named the way Home Assistant names them.

![Rule editor](docs/img/editor.png)

> [!TIP]
> The entity ID sits under the heading and in the *Replace entity* dialog. That is the case for swapping a device: the rules move along and keep their identifiers.

#### Exporting and importing rules

- **Moving one rule:** in the editor, *Export* downloads the rule as a file, even unsaved. *Load from file* in the editor of another entity fills the editor with it — for that entity. Nothing is stored until you press *Save*. That is how the bathroom window gets the same rule as the kitchen window.
- **Moving to another installation:** below the rule overview, *Export all rules* downloads the whole set, escalation groups included. *Import rules* on the new installation first shows what would happen and only creates anything on click.

On import, every rule is created anew. Anything that already exists in exactly the same form is skipped — reading the same file twice does not produce duplicate notifications. Rules whose entity does not exist on the new installation are skipped as well; the preview names them. A rule's entity is taken into monitoring when needed.

### Discovery

Finds entities by type, name or entity ID and takes them into monitoring. The toggles narrow the list to monitored entities, to monitored ones without a rule, or to entities with a suggestion; the types present in your installation sit below as pills with their counts. Where there is a rule suggestion — and only there — you find *View suggestions*: the condition in building blocks, with the reason underneath.

*Adopt* leads straight into the editor for the first rule. Fifty hits are loaded; *Load more* fetches the next ones. To remove an entity again, go to the page of its rules.

![Discovery with a suggestion](docs/img/discovery.png)

Suggestions that rest on nothing but a word in the name are not offered: they cost more trust than they earn.

Besides devices you can watch **helpers** too — toggle, number, dropdown, text, date and time, counter, timer and schedule. They often hold exactly the state a notification is about.

Anything carrying a state that holds and falls away again can be watched: sensors and binary sensors, covers and valves, locks, climate and water heaters, vacuums and lawn mowers, switches, lights, fans, humidifiers, sirens, media players, remotes, presence and persons, alarm panels, updates, and the number, selection, text, date, time and to-do entities an integration provides. Buttons and events are left out on purpose: their state is the moment they last fired, so no condition on them could ever hold or end.

---

## Rules

A rule always belongs to exactly one entity. Its value comes from that entity's state or from one of its attributes.

| Condition | Effect |
|-----------|--------|
| **State is** | Holds while the state is present. |
| **State is not** | Holds while the state is none of the given ones. |
| **State changes to** | Triggers on the change into the target state and stays while that state is present. |
| **Value goes above or below** | Numeric comparison, optionally with hysteresis. |

Two refinements can be combined with any condition:

| Field | Effect |
|-------|--------|
| **Release threshold** | Hysteresis: the notification stays until the value passes this threshold again — not already when it falls back past the trigger threshold. |
| **Only after … minutes** | The condition has to hold without interruption for that long before the notification appears. |

Placeholders are available in the message:

| Placeholder | Content |
|-------------|---------|
| `{name}` | display name of the entity |
| `{state}` | current state |
| `{value}` | evaluated value (state or attribute) |
| `{unit}` | unit, where there is one |

Several rules on the same entity may hold at once and then produce parallel notifications.

### Combining conditions

A rule may ask for more than one condition at a time. Every further condition is a condition in its own right — state, attribute or numeric comparison — and it may look at **another entity** than the one the rule belongs to. That is the point of it: *window open while the heating is running* is a statement about two entities, but a notification about the window.

| Combination | Logic |
|-------------|-------|
| **All conditions must apply** | AND |
| **One condition is enough** | OR |
| **not**, per condition | NOT |

What stays as it was:

- The rule still belongs to exactly one entity. It is the subject of the notification, it provides the placeholders of the message, and it decides area and floor in the history.
- The time condition counts for the combination as a whole: everything has to hold without interruption for that long.
- A release threshold belongs to the single numeric condition that carries it, and the editor offers it for the first one.

What is new:

- An entity that only appears in a condition does **not** have to be adopted. It is watched, but it produces no notifications of its own and gets no suggestions.
- The rule is evaluated again whenever *any* of its entities changes — not only its own.
- Leave the entity field of a condition empty and it refers to the rule's own entity. Useful for a second attribute of the same thing.

> [!NOTE]
> An entity that is missing or `unavailable` makes its condition *undecidable*, not false. With **All conditions** the rule then does not hold; with **One condition** the others still count. This matters for a negated condition: "nobody is home" must not become true just because presence detection dropped out.

Mixed precedence — `A and (B or C)` — is deliberately not offered: it cannot be shown honestly in the editor without brackets. Levels of a rule group carry no further conditions either; their order is defined by their thresholds alone.

> [!NOTE]
> An entity-based notification ends when its condition no longer holds, when its rule is deleted, or when its entity is removed from monitoring. It can also be deactivated by hand in the dashboard — that ends this one notification, not the rule, which keeps watching.

---

## Rule groups

A rule group bundles several numeric rules of the same entity into escalation levels. Only the highest level that holds is visible; every change of level is its own entry in the history.

```
Level 1  from 40  Info
Level 2  from 50  Warning
Level 3  from 60  Alarm
```

Each level carries its own state so that its hysteresis works independently of the others. State rules form no groups: without an order between states there is no escalation to define.

---

## Lovelace card

The card ships with the integration and registers itself as a Lovelace resource.

![The card: list, counts, and today's history unfolded](docs/img/karte.png)

```yaml
type: custom:notification-center-card
mode: list             # list | counts, default list
title: Notifications   # optional
max: 10                # optional, at most this many per category
show_events_today: true
show_history: false    # optional, a link to today's events
history_max: 5         # optional, at most this many of them
```

| Field | Type | Default | Meaning |
|-------|------|---------|---------|
| `mode` | `list` \| `counts` | `list` | Individual notifications, or just the numbers per category |
| `title` | text | — | Heading of the card |
| `max` | number | — | At most this many notifications per category |
| `show_events_today` | boolean | `true` | Footer with the number of events today |
| `show_history` | boolean | `false` | Adds a link in the footer that unfolds today's events, closed ones included |
| `history_max` | number | `5` | At most this many entries behind that link |

### Today's history

The card itself shows what is **active** right now. What already happened today sits behind a link, the same way the panel's dashboard links to its history:

```yaml
type: custom:notification-center-card
show_history: true
history_max: 5
```

The footer then reads *23 events today · Today →*. One click unfolds the list, another hides it again. It shows closed events too — that is the point of looking back at the day — each with its time and how long it lasted; still running ones are marked as active. A row with a linked entity opens that entity, just like the rows above it.

Nothing is fetched until you use the link: folded up, the card asks the backend for nothing and takes no more room than before. While it is open, the list is refreshed whenever something changes. The day starts at midnight in the timezone of the browser, so "today" means today, not the last 24 hours.

> [!NOTE]
> `history_max` only limits what the card displays. The full history stays in the panel, with filters, search and paging.

The looks can be adjusted through CSS variables, in a theme or with `card_mod`; every building block also carries a `part` name for `::part()`.

```yaml
--notification-center-alarm-color
--notification-center-warning-color
--notification-center-info-color
--notification-center-heading-color
--notification-center-heading-size
--notification-center-message-size
--notification-center-time-color
--notification-center-time-size
--notification-center-row-gap
--notification-center-row-padding
--notification-center-bar-width
--notification-center-card-padding
--notification-center-divider
```

> [!NOTE]
> Reloading the integration keeps the card's resource entry. It belongs to the dashboard configuration; removing it would break every card already placed.

---

## Automation API

Three actions are available to automations. **Owner and ID together form the unique key**; two automations may use the same ID without affecting each other.

```yaml
# Create. Calling again with the same key overwrites the existing
# notification instead of adding a second one.
action: notification_center.create
data:
  notification_id: water_leak
  type: alarm            # info | warning | alarm
  message: Water leak in the basement
  title: Basement        # optional
  entity_id: binary_sensor.leak_basement   # optional, makes it clickable
  duration: "00:15:00"   # optional, ends it by itself
```

```yaml
# Update. Does not create an entry of its own in the history.
action: notification_center.update
data:
  notification_id: water_leak
  type: warning
  message: Water leak contained
```

```yaml
# Dismiss.
action: notification_center.dismiss
data:
  notification_id: water_leak
```

Without `owner`, the calling automation is derived from the call context. That is an approximation; with nested scripts it can miss. If you rely on clean separation, state `owner` explicitly.

The integration also fires a `notification_center_event` on the Home Assistant event bus for every start, change and end.

---

## HA system messages

Home Assistant keeps its own notifications behind the bell in the sidebar: failed login attempts, invalid configuration, integrations that need attention, finished backups. The Notification Center can adopt them, so that dashboard, history and counters show the whole picture instead of only what was set up here.

Off by default — nobody should find messages in their dashboard after an update that they never configured. *Configure* on the integration switches it on and sets the type they appear as; Home Assistant does not rank its own messages, so that choice is yours.

| | |
|---|---|
| Where they appear | Dashboard, history and the counter entities, marked **HA** |
| Filtering | History → source → *System message* |
| Text | Condensed to one line and shortened to 300 characters; the full text stays in Home Assistant |
| Start | When Home Assistant created the message, not when it was adopted |
| End | When Home Assistant discards it |

The direction is one-way on purpose: Home Assistant reports, the Notification Center shows. Discarding a system message stays where it belongs, at the bell — the Notification Center never discards anything on Home Assistant's behalf.

On start, both directions are reconciled: what stands in the sidebar is adopted, so a restart does not hide what Home Assistant reported while booting, and what the sidebar no longer holds is ended. The second half matters because persistent notifications live in memory only — a restart drops them without reporting their end, while the Notification Center's own entries survive it on purpose. The end time can then only be the moment of reconciliation; the entry's duration includes the downtime.

Repairs and updates are not part of this. They are separate mechanisms with their own screens, and an update can already be watched with an ordinary rule on its `update` entity.

---

## Entities

Five counters are available as sensors. Their values come from the running state rather than from a query against the log, and they are written forward as events happen.

| Entity | Meaning |
|--------|---------|
| `sensor.notification_center_alarm_count` | active alarms |
| `sensor.notification_center_warning_count` | active warnings |
| `sensor.notification_center_info_count` | active info notifications |
| `sensor.notification_center_active_count` | active notifications in total |
| `sensor.notification_center_events_today` | events since midnight |

---

## Settings

Through *Configure* on the integration:

| Setting | Values | Meaning |
|---------|--------|---------|
| **History retention** | 7, 30, 90, 365 days, unlimited | Older entries are removed |
| **Maximum number of events** | 1,000, 5,000, 10,000, 50,000 | Oldest first |
| **Analysis period** | 1 to 90 days | How far the history analysis looks back |
| **Adopt Home Assistant's notifications** | on / off | The messages behind the bell appear here too |
| **Type of the system messages** | Information, Warning, Alarm | How urgent they appear |
| **Paused** | on / off | While paused, no new notifications appear |

The collapsible section **Discovery** limits what the Discovery page offers:

| Setting | Default | Meaning |
|---------|---------|---------|
| **Offered types** | all | Only these types appear; types added by a later update are offered automatically |
| **Hide areas** | none | Also applies to entities that only get their area from their device |
| **Hide entities** | none | Individual entities that should never be offered |
| **Hide entities hidden in Home Assistant** | on | What you hid in Home Assistant stays hidden here too |
| **Hide diagnostic and configuration entities** | off | Off by default: battery levels are often diagnostic entities |

Entities that are already monitored always stay visible. When the settings hide something, the Discovery page says so below the list, with a link to the settings.

Both retention limits apply at the same time. Active notifications are never removed.

While paused, running notifications stay untouched; on resume the current states are evaluated again. Everything is covered by the Home Assistant backup; there is deliberately no backup of its own.

---

## How it works

A single integration with logically separated modules. All business logic lives in the backend; the frontend displays and calls the backend API.

![Architecture of the Notification Center](docs/img/architektur.svg)

```
custom_components/notification_center/
  api/            WebSocket commands and services
  discovery/      entity search, suggestions, history analysis
  rules/          rule models, evaluation, state listener
  notifications/  models, lifecycle, engine
  storage/        configuration (JSON) and events (SQLite)
  frontend/       panel and card (build-free ES modules)
```

**Persistence.** The configuration lives in Home Assistant storage as JSON. The events live in an SQLite file of their own under `<config>/notification_center/events.db` — no database server, no external service, and included in the Home Assistant backup. SQLite is needed because up to 50,000 events have to stay fast with server-side filtering, searching, sorting, paging and cleanup.

**Performance.** Monitoring is fully event-based: only the adopted entities are watched, there is no loop over all entities and no polling. Timers exist only for rules whose condition already holds. The counters are written forward and never computed from the log; after a restart, recovery costs two queries.

The history analysis prefers Home Assistant's long-term statistics — for seven days that is at most 168 rows instead of possibly tens of thousands of raw states. It runs only on request, never in the background; the entity search does not touch the database at all.

---

## Languages

The interface speaks **English**, **German** and **Spanish**. It follows the language Home Assistant reports for the signed-in user; a regional variant such as `de-CH` falls back to `de`, anything else to English. The notifications themselves stay exactly as your rules wrote them.

Translated are the panel and the card, the integration's texts inside Home Assistant, and the suggestions from Discovery.

<details>

<summary>Adding a language</summary>

<br>

Three places, one file each:

1. Create `custom_components/notification_center/frontend/translations/<code>.js` — a copy of `en.js` is the easiest start — and register it in `SPRACHEN` in `frontend/i18n.js`.
2. Add an entry to `TEXTE` in `custom_components/notification_center/discovery/texte.py`; those are the texts of the suggestions.
3. Create `custom_components/notification_center/translations/<code>.json`, modelled on `en.json`; that is the setup inside Home Assistant.

Missing keys are allowed: they fall back to English. The tests check that no language brings unknown keys along and that the placeholders match.

</details>

---

## Transparency

This integration was developed with the help of an AI assistant (Claude). Design, review and release were with a human.

The integration itself contains **no** AI: it evaluates the rules you set, nothing else. The Discovery suggestions, too, come from descriptive metadata and classical statistics (quantiles, interquartile range) — no model, no training, no inference. No data is transferred to third parties.

The transparency obligations of Article 50 of the AI Act (EU) 2024/1689 therefore do not apply here: they cover AI systems, while rule-based software is explicitly excluded. The Data Act (EU) 2023/2854 contains no labelling duty for AI. This paragraph gives context and is not legal advice.

---

## License

MIT, see [LICENSE](LICENSE).
