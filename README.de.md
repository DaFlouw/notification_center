<img src="icon.png" alt="" width="110" align="right">

# Notification Center

*[English](README.md) · **Deutsch***

Ein zentrales, lokales Benachrichtigungs- und Ereignissystem fuer Home Assistant: es ueberwacht ausgewaehlte Entities, erzeugt daraus zustandsgebundene Meldungen, fuehrt eine dauerhafte Historie und stellt Automationen eine eigene API bereit.

[![Release](https://img.shields.io/github/v/release/DaFlouw/notification_center?style=for-the-badge)](https://github.com/DaFlouw/notification_center/releases) [![Stars](https://img.shields.io/github/stars/DaFlouw/notification_center?style=for-the-badge)](https://github.com/DaFlouw/notification_center/stargazers) [![Letzter Commit](https://img.shields.io/github/last-commit/DaFlouw/notification_center?style=for-the-badge)](https://github.com/DaFlouw/notification_center/commits/main) [![HACS](https://img.shields.io/badge/HACS-Benutzerdefiniert-41BDF5?style=for-the-badge&logo=home-assistant)](https://hacs.xyz/) [![Home Assistant](https://img.shields.io/badge/Home%20Assistant-2026.8%2B-41BDF5?style=for-the-badge&logo=home-assistant)](https://www.home-assistant.io/) [![Lizenz](https://img.shields.io/github/license/DaFlouw/notification_center?style=for-the-badge)](LICENSE)

![Das Dashboard des Notification Centers](docs/img/dashboard.png)

Es arbeitet ausschliesslich mit Daten der lokalen Home-Assistant-Instanz: keine externen Datenquellen, keine Cloud, keine externe Datenbank.

## Inhalt

**[`Installation`](#installation)**  **[`Einrichtung`](#einrichtung)**  **[`Das Panel`](#das-panel)**  **[`Regeln`](#regeln)**  **[`Regelgruppen`](#regelgruppen)**  **[`Lovelace-Card`](#lovelace-card)**  **[`Automations-API`](#automations-api)**  **[`HA-Systemnachrichten`](#ha-systemnachrichten)**  **[`Entities`](#entities)**  **[`Einstellungen`](#einstellungen)**  **[`Wie es arbeitet`](#wie-es-arbeitet)**  **[`Sprachen`](#sprachen)**  **[`Transparenz`](#transparenz)**  **[`Lizenz`](#lizenz)**

---

## Installation

**Niedrigste unterstuetzte Home-Assistant-Version:** 2026.8.0

<details>

<summary>Mit HACS (empfohlen)</summary>

<br>

So kommen Aktualisierungen ueber den Home Assistant Community Store zu dir. Jeder Versions-Tag erzeugt automatisch ein GitHub-Release, dem HACS folgt.

1. Ist HACS noch nicht installiert, folge der Anleitung auf [hacs.xyz](https://hacs.xyz/docs/use/download/download/)
2. In der Seitenleiste auf **HACS** gehen
3. Oben rechts auf die drei Punkte, dann auf **Benutzerdefinierte Repositories** — oder gleich den blauen Knopf unten benutzen
4. `DaFlouw/notification_center` eintragen, Kategorie **Integration**, auf **Hinzufuegen**
5. Nach *Notification Center* suchen und auf **Herunterladen**
6. Home Assistant **neu starten**
7. Weiter bei [Einrichtung](#einrichtung)

</details>

<details>

<summary>Ohne HACS</summary>

<br>

1. Das [aktuelle Release](https://github.com/DaFlouw/notification_center/releases/latest) als ZIP herunterladen
2. Den Ordner `custom_components/notification_center` daraus nach `<config>/custom_components/` kopieren, sodass `<config>/custom_components/notification_center/manifest.json` existiert
3. Home Assistant **neu starten**
4. Weiter bei [Einrichtung](#einrichtung)

Bei einer Aktualisierung den Ordner ersetzen und erneut neu starten. Konfiguration und Historie liegen ausserhalb dieses Ordners und bleiben dabei erhalten.

</details>

<br>

[![Notification Center im Home Assistant Community Store (HACS) oeffnen](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=DaFlouw&repository=notification_center&category=integration)

<br>

> [!IMPORTANT]
> Ein Neuladen der Integration genuegt nach einer Aktualisierung **nicht**. Home Assistant fuehrt den bereits geladenen Python-Code weiter aus, bis es neu startet. Ob die neue Fassung wirklich laeuft, verraet die Versionsangabe im Panel.

---

## Einrichtung

Nach dem Neustart unter *Einstellungen → Geraete & Dienste → Integration hinzufuegen* das **Notification Center** auswaehlen. Es gibt genau eine Instanz pro Installation.

[![Notification Center zu Home Assistant hinzufuegen](https://my.home-assistant.io/badges/config_flow_start.svg)](https://my.home-assistant.io/redirect/config_flow_start/?domain=notification_center)

Danach erscheint **Notification Center** in der Seitenleiste. Beim ersten Aufruf fuehrt ein kurzer Assistent in die Discovery; er laesst sich ueberspringen und kommt dann nicht wieder.

---

## Das Panel

Vier Bereiche, erreichbar ueber die Reiter am Kopf.

### Dashboard

Zeigt ausschliesslich **aktive** Meldungen. Vier Kacheln oben geben den Ueberblick und sind zugleich der Filter: ein Klick auf *Alarme* laesst nur Alarme stehen, ein zweiter zeigt wieder alles; die vierte fuehrt zu den Ereignissen von heute. Darunter stehen die Meldungen nach Dringlichkeit, jeweils mit Text, Raum, Ausloeseuhrzeit und Laufzeit. Jede Dringlichkeit hat ihre eigene Farbe und ihre eigene Form und ist damit auf einen Blick zu unterscheiden. Eine Meldung mit verknuepfter Entity ist anklickbar und oeffnet deren Detailansicht.

Die Version der Integration steht hier und nur hier, klein am Fuss der Seite; daneben fuehrt *Einstellungen* zur Seite der Integration in Home Assistant.

![Dashboard](docs/img/dashboard.png)

Jede Meldung laesst sich **deaktivieren** — von Hand abhaken, ohne auf ihre Bedingung zu warten. Sie verschwindet aus dem Dashboard, bleibt in der Historie als deaktiviert gekennzeichnet und ist von dort wieder aktivierbar. Solange ihre Bedingung ununterbrochen anliegt, kehrt sie nicht von allein zurueck; entfaellt die Bedingung und tritt erneut auf, meldet sie wieder — als das neue Ereignis, das sie dann ist.

### Historie

Aktive und abgeschlossene Ereignisse, neueste zuerst und nach Tagen gegliedert. Was noch laeuft, ist getoent und faellt beim Ueberfliegen auf. Filtern nach Typ, Quelle, Zeitraum und Bereich sowie die Volltextsuche laufen im Backend, nicht im Browser. Wie viele Eintraege eine Seite umfasst, waehlst du selbst: 50, 100 oder 200.

![Historie](docs/img/historie.png)

Ein deaktivierter Eintrag ist gekennzeichnet und traegt **Wieder aktivieren**. Fortgesetzt wird derselbe Datensatz: derselbe Beginn, kein zweiter Eintrag im Log, und die Dauer zaehlt weiter ab dem urspruenglichen Beginn. Ist die Bedingung inzwischen entfallen, endet die Meldung sofort wieder — eine Meldung ohne Bedingung gibt es nicht.

Aktive Meldungen tragen kein Loeschkreuz: der Datensatz einer laufenden Meldung ist nichts, was man wegwirft. Erst deaktivieren, oder ihre Bedingung abwarten.

### Regeln

Der gesamte Regelbestand, nach Geschoss und Raum. Jede Regel zeigt ihre Bedingung als Bausteine — *Zustand ist **on***, *laenger als **15 min***, *und nicht Alex · Zustand ist **home*** — und ob sie gerade meldet. Was keinem Raum zugeordnet ist, sammelt sich am Ende.

Die Seite ist dafuer gebaut, mit wachsendem Bestand brauchbar zu bleiben:

- Was gerade meldet, steht angeheftet ganz oben.
- Geschosse lassen sich einklappen und sagen zugeklappt, wie viele Regeln sie fuehren und ob eine davon meldet. Ab mehr als 24 Regeln starten Geschosse zugeklappt, in denen nichts meldet.
- Die dichte Liste zeigt eine Zeile je Regel, jeden Raum als eigenes Feld; ab mehr als 24 Regeln ist sie die Vorgabe und jederzeit umschaltbar. Ein Raum mit neun oder mehr Regeln zeigt die ersten sechs und bietet den Rest hinter *n weitere zeigen* an; was gerade meldet, wird nie verborgen, und waehrend einer Suche oder eines Filters wird nichts gekuerzt.
- Die Suche erfasst Entity, Raum, Bedingung und Meldungstext; Filter grenzen auf einen Typ, auf verknuepfte oder auf abgeschaltete Regeln ein. Die Gliederung nach Typ statt nach Geschoss ist einen Klick entfernt.

Darstellung, Gliederung und Eingeklapptes merkt sich der Browser.

Ganz unten steht, sofern es welche gibt, **Uebernommen, aber ohne Regel**: Entities, die beobachtet werden, aber nie etwas melden. Von dort legst du die erste Regel an oder nimmst die Entity wieder heraus.

![Regeluebersicht](docs/img/regeln.png)

Von hier fuehrt **Bearbeiten** in den Editor, eine eigene Seite. Oben zeigt er die Regel als Ablauf — die Bedingungen mit ihrem Wert von jetzt, die Wartezeit, die Meldung — und sagt, ob sie in diesem Moment zutrifft. Darunter drei Schritte: *Wann soll gemeldet werden?*, *Wie lange muss das anhalten?*, *Was soll erscheinen?* Zustaende, Wartezeit und Typ waehlst du per Klick; die Zustaende heissen wie in Home Assistant.

![Regel-Editor](docs/img/editor.png)

> [!TIP]
> Die Entity-ID steht unter der Ueberschrift und im Dialog von *Entity ersetzen*. Das ist der Fall fuer einen Geraetetausch: die Regeln wandern mit und behalten ihre Kennungen.

#### Regeln exportieren und importieren

- **Eine Regel uebertragen:** Im Editor laedt *Exportieren* die Regel als Datei herunter, auch ungespeichert. *Aus Datei laden* im Editor einer anderen Entity fuellt den Editor mit ihr — fuer diese Entity. Gespeichert wird erst mit *Speichern*. So bekommt das Badfenster dieselbe Regel wie das Kuechenfenster.
- **Umzug auf eine andere Anlage:** Unter der Regeluebersicht laedt *Alle Regeln exportieren* den ganzen Bestand herunter, Eskalationsgruppen eingeschlossen. *Regeln importieren* auf der neuen Anlage zeigt zuerst, was geschehen wuerde, und legt erst auf Klick an.

Beim Import wird jede Regel neu angelegt. Was es schon genau so gibt, wird uebersprungen — dieselbe Datei zweimal einzulesen ergibt keine doppelten Meldungen. Ebenso uebersprungen werden Regeln, deren Entity es auf der neuen Anlage nicht gibt; die Vorschau nennt sie. Die Entity einer Regel wird bei Bedarf mit uebernommen.

### Discovery

Findet Entities nach Typ, Name oder Entity-ID und uebernimmt sie in die Ueberwachung. Die Umschalter grenzen auf Ueberwachte, auf Ueberwachte ohne Regel oder auf Entities mit Vorschlag ein; die Typen der eigenen Anlage stehen als Pillen mit ihrer Anzahl darunter. Wo es einen Regelvorschlag gibt — und nur dort —, steht *Vorschlaege ansehen*: die Bedingung in Bausteinen, darunter die Begruendung.

*Uebernehmen* fuehrt gleich in den Editor der ersten Regel. Geladen werden fuenfzig Treffer; *Weitere laden* holt die naechsten. Eine Entity wieder entfernen kannst du auf der Seite ihrer Regeln.

![Discovery mit Vorschlag](docs/img/discovery.png)

Vorschlaege, die bloss auf einem Wort im Namen beruhen, werden nicht angeboten: sie kosten mehr Vertrauen, als sie einbringen.

Neben Geraeten lassen sich auch **Helfer** ueberwachen — Schalter, Zahl, Auswahl, Text, Datum und Zeit, Zaehler, Timer und Zeitplan. Sie halten oft genau den Zustand, um den es beim Melden geht.

Ueberwachbar ist alles, was einen Zustand traegt, der anliegt und wieder abfaellt: Sensoren und Binaersensoren, Abdeckungen und Ventile, Schloesser, Klima und Warmwasser, Staubsauger und Maehroboter, Schalter, Licht, Lueftung, Luftbefeuchter, Sirenen, Medienspieler, Fernbedienungen, Anwesenheit und Personen, Alarmanlagen, Aktualisierungen sowie die Zahl-, Auswahl-, Text-, Datums-, Zeit- und Aufgabenlisten-Entities, die Integrationen stellen. Knoepfe und Ereignisse bleiben bewusst draussen: Ihr Zustand ist der Zeitpunkt der letzten Ausloesung, darauf kann keine Bedingung dauerhaft zutreffen oder enden.

---

## Regeln

Eine Regel gehoert immer zu genau einer Entity. Als Wertquelle dient ihr Zustand oder eines ihrer Attribute.

| Bedingung | Wirkung |
|-----------|---------|
| **Zustand ist** | Gilt, solange der Zustand anliegt. |
| **Zustand ist nicht** | Gilt, solange der Zustand keiner der angegebenen ist. |
| **Zustand aendert sich zu** | Loest beim Wechsel in den Zielzustand aus und bleibt, solange dieser anliegt. |
| **Wert ueber- oder unterschreitet** | Numerischer Vergleich, wahlweise mit Hysterese. |

Dazu zwei Verfeinerungen, die sich mit jeder Bedingung kombinieren lassen:

| Feld | Wirkung |
|------|---------|
| **Rueckkehrschwelle** | Hysterese: die Meldung bleibt bestehen, bis der Wert diese Schwelle wieder passiert — nicht schon beim Unterschreiten der Ausloeseschwelle. |
| **Erst nach … Minuten** | Die Bedingung muss ununterbrochen so lange anliegen, bevor die Meldung entsteht. |

Im Meldungstext stehen Platzhalter zur Verfuegung:

| Platzhalter | Inhalt |
|-------------|--------|
| `{name}` | Anzeigename der Entity |
| `{state}` | aktueller Zustand |
| `{value}` | ausgewerteter Wert (Zustand oder Attribut) |
| `{unit}` | Einheit, sofern vorhanden |

Mehrere Regeln derselben Entity duerfen gleichzeitig gelten und erzeugen dann parallele Meldungen.

### Bedingungen verknuepfen

Eine Regel darf mehrere Bedingungen gleichzeitig verlangen. Jede weitere ist eine vollwertige Bedingung — Zustand, Attribut oder numerischer Vergleich — und darf eine **andere Entity** betrachten als die, zu der die Regel gehoert. Genau darum geht es: *Fenster offen, waehrend die Heizung laeuft* ist eine Aussage ueber zwei Entities, aber eine Meldung ueber das Fenster.

| Verknuepfung | Logik |
|--------------|-------|
| **Alle Bedingungen muessen zutreffen** | UND |
| **Eine Bedingung genuegt** | ODER |
| **nicht**, je Bedingung | NICHT |

Was bleibt, wie es war:

- Die Regel gehoert weiterhin zu genau einer Entity. Sie ist der Gegenstand der Meldung, liefert die Platzhalter des Meldungstexts und bestimmt Raum und Geschoss in der Historie.
- Die Zeitbedingung gilt fuer die Verknuepfung als Ganzes: alles zusammen muss ununterbrochen so lange anliegen.
- Eine Rueckkehrschwelle gehoert zu der numerischen Bedingung, die sie traegt; der Editor bietet sie fuer die erste an.

Was neu ist:

- Eine Entity, die nur in einer Bedingung vorkommt, muss **nicht** uebernommen sein. Sie wird beobachtet, erzeugt aber keine eigenen Meldungen und bekommt keine Vorschlaege.
- Die Regel wird neu bewertet, sobald sich *irgendeine* ihrer Entities aendert — nicht nur ihre eigene.
- Bleibt das Entity-Feld einer Bedingung leer, gilt sie fuer die Entity der Regel selbst. Praktisch fuer ein zweites Attribut derselben Sache.

> [!NOTE]
> Eine fehlende oder `unavailable` gemeldete Entity macht ihre Bedingung *unentscheidbar*, nicht falsch. Bei **Alle Bedingungen** gilt die Regel dann nicht, bei **Eine Bedingung** zaehlen die uebrigen weiter. Wichtig wird das bei einer verneinten Bedingung: "niemand ist zuhause" darf nicht wahr werden, nur weil die Anwesenheitserkennung ausgefallen ist.

Gemischte Vorrang-Ketten — `A und (B oder C)` — sind bewusst nicht vorgesehen: ohne Klammern liessen sie sich im Editor nicht ehrlich darstellen. Auch die Stufen einer Regelgruppe tragen keine weiteren Bedingungen; ihre Reihenfolge ergibt sich allein aus den Schwellen.

> [!NOTE]
> Eine entity-basierte Meldung endet, wenn ihre Bedingung nicht mehr gilt, ihre Regel geloescht oder ihre Entity aus der Ueberwachung genommen wird. Im Dashboard laesst sie sich zusaetzlich von Hand deaktivieren — das beendet diese eine Meldung, nicht die Regel, die weiter ueberwacht.

---

## Regelgruppen

Eine Regelgruppe buendelt mehrere numerische Regeln derselben Entity zu Eskalationsstufen. Sichtbar ist immer nur die hoechste erfuellte Stufe; jeder Stufenwechsel ist ein eigener Eintrag in der Historie.

```
Stufe 1  ab 40  Info
Stufe 2  ab 50  Warnung
Stufe 3  ab 60  Alarm
```

Jede Stufe fuehrt ihren eigenen Zustand mit, damit ihre Hysterese unabhaengig von den anderen arbeitet. Zustandsregeln bilden keine Gruppen: ohne Ordnung zwischen den Zustaenden laesst sich keine Eskalation definieren.

---

## Lovelace-Card

Die Card kommt mit der Integration und traegt sich selbst in die Lovelace-Ressourcen ein.

![Die Card: Liste, Zaehler und die aufgeklappte Tageshistorie](docs/img/karte.png)

```yaml
type: custom:notification-center-card
mode: list             # list | counts, Vorgabe list
title: Meldungen       # optional
max: 10                # optional, hoechstens so viele je Kategorie
show_events_today: true
show_history: false    # optional, Link zu den Ereignissen des Tages
history_max: 5         # optional, hoechstens so viele davon
```

| Feld | Typ | Vorgabe | Bedeutung |
|------|-----|---------|-----------|
| `mode` | `list` \| `counts` | `list` | Einzelne Meldungen oder nur die Zahlen je Kategorie |
| `title` | Text | — | Ueberschrift der Karte |
| `max` | Zahl | — | Hoechstens so viele Meldungen je Kategorie |
| `show_events_today` | Boolean | `true` | Fusszeile mit den Ereignissen des Tages |
| `show_history` | Boolean | `false` | Setzt in die Fusszeile einen Link, der die Ereignisse des Tages aufklappt, auch die abgeschlossenen |
| `history_max` | Zahl | `5` | Hoechstens so viele Eintraege hinter diesem Link |

### Die Ereignisse des Tages

Die Card selbst zeigt, was **gerade** anliegt. Was heute schon war, liegt hinter einem Verweis -- so wie im Panel das Dashboard auf die Historie verweist:

```yaml
type: custom:notification-center-card
show_history: true
history_max: 5
```

In der Fusszeile steht dann *23 Ereignisse heute · Heute →*. Ein Klick klappt die Liste auf, ein zweiter wieder zu. Gezeigt werden auch abgeschlossene Ereignisse -- genau darum geht es beim Blick zurueck auf den Tag -- jeweils mit Uhrzeit und Dauer; noch laufende sind als aktiv gekennzeichnet. Eine Zeile mit verknuepfter Entity oeffnet diese, wie die Zeilen darueber.

Geholt wird erst beim Aufklappen: zugeklappt fragt die Card nichts ab und braucht keinen Platz mehr als zuvor. Solange sie offen ist, wird die Liste bei jeder Aenderung neu geholt. Der Tag beginnt um Mitternacht in der Zeitzone des Browsers -- "heute" heisst also heute und nicht "die letzten 24 Stunden".

> [!NOTE]
> `history_max` begrenzt nur die Anzeige in der Card. Die vollstaendige Historie bleibt im Panel, mit Filtern, Suche und Blaettern.

Das Aussehen laesst sich ueber CSS-Variablen anpassen, im Theme oder per `card_mod`; alle Bausteine tragen zusaetzlich einen `part`-Namen fuer `::part()`.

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
> Beim Neuladen der Integration bleibt der Ressourceneintrag der Card bestehen. Er gehoert zur Dashboard-Konfiguration; ihn zu entfernen wuerde jede bereits eingerichtete Karte zerstoeren.

---

## Automations-API

Drei Aktionen stehen Automationen zur Verfuegung. **Owner und ID bilden zusammen den eindeutigen Schluessel**; zwei Automationen duerfen dieselbe ID verwenden, ohne sich zu beeinflussen.

```yaml
# Erzeugen. Ein erneuter Aufruf mit demselben Schluessel ueberschreibt die
# bestehende Meldung, statt eine zweite anzulegen.
action: notification_center.create
data:
  notification_id: wasserleck
  type: alarm            # info | warning | alarm
  message: Wasserleck im Keller
  title: Keller          # optional
  entity_id: binary_sensor.leckmelder_keller   # optional, macht sie klickbar
  duration: "00:15:00"   # optional, beendet sie von selbst
```

```yaml
# Aendern. Erzeugt keinen eigenen Eintrag in der Historie.
action: notification_center.update
data:
  notification_id: wasserleck
  type: warning
  message: Wasserleck eingedaemmt
```

```yaml
# Beenden.
action: notification_center.dismiss
data:
  notification_id: wasserleck
```

Ohne `owner` wird die aufrufende Automation ueber den Aufrufkontext ermittelt. Das ist eine Naeherung; bei verschachtelten Skripten kann sie danebengehen. Wer sich auf saubere Trennung verlassen will, gibt `owner` ausdruecklich an.

Zusaetzlich feuert die Integration bei jedem Beginn, jeder Aenderung und jedem Ende ein Ereignis `notification_center_event` auf dem Home-Assistant-Eventbus.

---

## HA-Systemnachrichten

Home Assistant fuehrt seine eigenen Meldungen hinter der Glocke in der Seitenleiste: fehlgeschlagene Anmeldeversuche, ungueltige Konfiguration, Integrationen, die Aufmerksamkeit brauchen, abgeschlossene Sicherungen. Das Notification Center kann sie uebernehmen, damit Dashboard, Historie und Zaehler das vollstaendige Bild zeigen und nicht nur das, was hier eingerichtet wurde.

Standardmaessig aus — niemand soll nach einem Update Meldungen im Dashboard finden, die er dort nie eingerichtet hat. *Konfigurieren* an der Integration schaltet die Uebernahme ein und legt fest, als welcher Typ die Meldungen erscheinen; Home Assistant bewertet seine eigenen nicht, diese Wahl liegt also bei dir.

| | |
|---|---|
| Wo sie erscheinen | Dashboard, Historie und die Zaehler-Entities, gekennzeichnet mit **HA** |
| Filtern | Historie → Herkunft → *Systemnachricht* |
| Text | Auf eine Zeile zusammengezogen und auf 300 Zeichen gekuerzt; der vollstaendige Text bleibt in Home Assistant |
| Beginn | Als Home Assistant die Meldung erzeugt hat, nicht als sie uebernommen wurde |
| Ende | Wenn Home Assistant sie verwirft |

Die Richtung ist bewusst einseitig: Home Assistant meldet, das Notification Center zeigt. Eine Systemnachricht abtun bleibt dort, wo es hingehoert, an der Glocke — das Notification Center verwirft nichts im Namen von Home Assistant.

Beim Start werden beide Richtungen abgeglichen: was in der Seitenleiste steht, wird uebernommen — ein Neustart verbirgt also nicht, was Home Assistant beim Hochfahren gemeldet hat — und was dort nicht mehr steht, wird beendet. Die zweite Haelfte ist noetig, weil persistente Benachrichtigungen nur im Speicher liegen: ein Neustart vergisst sie, ohne ihr Ende zu melden, waehrend die eigenen Eintraege ihn mit Absicht ueberdauern. Das Ende kann dann nur der Zeitpunkt des Abgleichs sein; die Dauer des Eintrags enthaelt die Ausfallzeit.

Reparaturen und Updates gehoeren nicht dazu. Sie sind eigene Mechanismen mit eigenen Oberflaechen, und ein Update laesst sich schon heute mit einer gewoehnlichen Regel auf seine `update`-Entity ueberwachen.

---

## Entities

Fuenf Zaehler stehen als Sensoren bereit. Ihre Werte stammen aus dem laufenden Zustand, nicht aus einer Abfrage des Logs, und werden ereignisgesteuert fortgeschrieben.

| Entity | Bedeutung |
|--------|-----------|
| `sensor.notification_center_alarm_count` | aktive Alarme |
| `sensor.notification_center_warning_count` | aktive Warnungen |
| `sensor.notification_center_info_count` | aktive Infos |
| `sensor.notification_center_active_count` | aktive Meldungen gesamt |
| `sensor.notification_center_events_today` | Ereignisse seit Mitternacht |

---

## Einstellungen

Ueber *Konfigurieren* an der Integration:

| Einstellung | Werte | Bedeutung |
|-------------|-------|-----------|
| **Aufbewahrung der Historie** | 7, 30, 90, 365 Tage, unbegrenzt | Aelteres wird entfernt |
| **Maximale Anzahl Ereignisse** | 1.000, 5.000, 10.000, 50.000 | Aeltestes zuerst |
| **Analysezeitraum** | 1 bis 90 Tage | Wie weit die Historienanalyse zurueckblickt |
| **Benachrichtigungen von Home Assistant uebernehmen** | an / aus | Die Meldungen hinter der Glocke erscheinen hier mit |
| **Typ der Systemnachrichten** | Information, Warnung, Alarm | Wie dringlich sie erscheinen |
| **Pausiert** | an / aus | Waehrend der Pause entstehen keine neuen Meldungen |

Der aufklappbare Abschnitt **Discovery** grenzt ein, was die Seite Discovery anbietet:

| Einstellung | Vorgabe | Bedeutung |
|-------------|---------|-----------|
| **Angebotene Typen** | alle | Nur diese Typen erscheinen; Typen, die ein spaeteres Update hinzufuegt, werden automatisch angeboten |
| **Bereiche ausblenden** | keine | Gilt auch fuer Entities, die ihren Bereich nur von ihrem Geraet haben |
| **Entities ausblenden** | keine | Einzelne Entities, die nie angeboten werden sollen |
| **In Home Assistant versteckte Entities ausblenden** | an | Was in Home Assistant versteckt ist, bleibt es auch hier |
| **Diagnose- und Konfigurations-Entities ausblenden** | aus | Standardmaessig aus: Batteriestaende sind oft Diagnose-Entities |

Bereits ueberwachte Entities bleiben immer sichtbar. Blenden die Einstellungen etwas aus, sagt die Discovery das unter der Liste, mit einem Verweis zu den Einstellungen.

Beide Aufbewahrungsgrenzen gelten gleichzeitig. Aktive Meldungen werden nie entfernt.

Waehrend einer Pause bleiben laufende Meldungen unberuehrt; beim Fortsetzen werden die aktuellen Zustaende neu bewertet. Gesichert wird alles vom Home-Assistant-Backup; eine eigene Sicherung gibt es bewusst nicht.

---

## Wie es arbeitet

Eine einzige Integration mit logisch getrennten Modulen. Die gesamte Geschaeftslogik liegt im Backend; das Frontend stellt dar und ruft die Backend-API auf.

![Aufbau des Notification Centers](docs/img/architektur.svg)

Die Beschriftung des Diagramms ist englisch; es ist dasselbe Bild wie in der englischen Fassung.

```
custom_components/notification_center/
  api/            WebSocket-Kommandos und Services
  discovery/      Entity-Suche, Vorschlaege, Historienanalyse
  rules/          Regelmodelle, Auswertung, State-Listener
  notifications/  Modelle, Lebenszyklus, Engine
  storage/        Konfiguration (JSON) und Ereignisse (SQLite)
  frontend/       Panel und Card (buildfreie ES-Module)
```

**Persistenz.** Die Konfiguration liegt im Home-Assistant-Storage als JSON. Die Ereignisse liegen in einer eigenen SQLite-Datei unter `<config>/notification_center/events.db` — kein Datenbankserver, kein externer Dienst, und vom Home-Assistant-Backup mitgesichert. SQLite ist noetig, weil bis zu 50.000 Ereignisse mit serverseitigem Filtern, Suchen, Sortieren, Paginieren und Aufraeumen performant bleiben muessen.

**Leistung.** Die Ueberwachung ist vollstaendig ereignisbasiert: beobachtet werden nur die uebernommenen Entities, es gibt keine Schleife ueber alle Entities und kein Polling. Timer entstehen ausschliesslich fuer Regeln, deren Bedingung bereits anliegt. Die Zaehler werden fortgeschrieben und nie aus dem Log berechnet; nach einem Neustart kostet die Wiederherstellung zwei Abfragen.

Die Historienanalyse nutzt bevorzugt die Langzeitstatistiken von Home Assistant — bei sieben Tagen sind das hoechstens 168 Zeilen statt womoeglich Zehntausender Rohzustaende. Sie laeuft nur auf Anforderung, nie im Hintergrund; die Entitysuche fasst die Datenbank gar nicht an.

---

## Sprachen

Die Oberflaeche spricht **Englisch**, **Deutsch** und **Spanisch**. Gewaehlt wird die Sprache, die Home Assistant fuer den angemeldeten Anwender meldet; eine regionale Variante wie `de-CH` faellt auf `de` zurueck, alles Uebrige auf Englisch. Die Meldungen selbst bleiben so, wie deine Regeln sie erzeugt haben.

Uebersetzt sind Panel und Card, die Texte der Integration in Home Assistant sowie die Vorschlaege der Discovery.

<details>

<summary>Eine Sprache ergaenzen</summary>

<br>

Drei Stellen, je eine Datei:

1. `custom_components/notification_center/frontend/translations/<code>.js` anlegen — am besten als Kopie von `en.js` — und in `frontend/i18n.js` in `SPRACHEN` eintragen.
2. In `custom_components/notification_center/discovery/texte.py` einen Eintrag in `TEXTE` ergaenzen; das sind die Texte der Vorschlaege.
3. `custom_components/notification_center/translations/<code>.json` anlegen, nach dem Vorbild von `en.json`; das ist die Einrichtung in Home Assistant.

Fehlende Schluessel sind erlaubt: sie fallen auf Englisch zurueck. Die Tests pruefen, dass keine Sprache unbekannte Schluessel mitbringt und dass die Platzhalter zusammenpassen.

</details>

---

## Transparenz

Diese Integration wurde mit Unterstuetzung eines KI-Assistenten (Claude) entwickelt. Entwurf, Pruefung und Freigabe lagen beim Menschen.

Die Integration selbst enthaelt **keine** KI: sie wertet ausschliesslich Regeln aus, die du festlegst. Auch die Vorschlaege der Discovery entstehen aus Beschreibungsdaten und klassischer Statistik (Quantile, Interquartilsabstand) — kein Modell, kein Training, keine Inferenz. Es werden keine Daten an Dritte uebertragen.

Damit greifen die Transparenzpflichten aus Artikel 50 der KI-Verordnung (EU) 2024/1689 hier nicht: sie gelten fuer KI-Systeme, waehrend regelbasierte Software ausdruecklich ausgenommen ist. Der Data Act (EU) 2023/2854 enthaelt keine Kennzeichnungspflicht fuer KI. Dieser Absatz ordnet ein und ist keine Rechtsberatung.

---

## Lizenz

MIT, siehe [LICENSE](LICENSE).
