"""Verbindet Home-Assistant-Zustandsaenderungen mit der Regelauswertung.

Diese Schicht ist bewusst duenn: sie beschafft Zustaende, ruft die reine
Auswertung auf und reicht deren Absichten weiter. Alle Entscheidungen liegen
in ``evaluator.py`` und ``intents.py``.

Die Ueberwachung ist vollstaendig ereignisbasiert (Spezifikation 6). Es wird
ausschliesslich auf die explizit uebernommenen Entities und auf die gehoert,
die eine Teilbedingung heranzieht; es gibt keine Schleife ueber alle Entities
und kein Polling. Zeitgesteuerte Auswertungen entstehen nur fuer Regeln, deren
Bedingung bereits anliegt.

Eine verknuepfte Regel wird ausgewertet, sobald sich *irgendeine* ihrer
beteiligten Entities aendert -- bewertet wird dabei immer die Regel als
Ganzes, gegen die Entity, der sie gehoert.
"""

from __future__ import annotations

import logging
from collections.abc import Awaitable, Callable, Iterable, Mapping
from datetime import datetime

from homeassistant.core import CALLBACK_TYPE, Event, EventStateChangedData, HomeAssistant, callback
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.event import (
    async_track_point_in_utc_time,
    async_track_state_change_event,
)
from homeassistant.util import dt as dt_util

from ..notifications.models import CloseReason
from ..storage.config_models import ConfigDocument
from ..storage.config_store import ConfigStore
from .evaluator import (
    UNAVAILABLE_STATES,
    GroupState,
    Phase,
    RuleState,
    evaluate_group,
    evaluate_rule,
    hold_met,
)
from .intents import IntentKind, NotificationIntent, intents_for_group, intents_for_rule
from .models import ConditionKind, EntitySnapshot, Rule, RuleGroup

_LOGGER = logging.getLogger(__name__)

#: Wird mit den anstehenden Aenderungen aufgerufen.
Dispatcher = Callable[[list[NotificationIntent]], Awaitable[None]]


class RuleEngine:
    """Wertet Regeln aus, sobald sich eine ueberwachte Entity aendert."""

    def __init__(
        self,
        hass: HomeAssistant,
        config_store: ConfigStore,
        dispatch: Dispatcher,
    ) -> None:
        self._hass = hass
        self._config_store = config_store
        self._dispatch = dispatch

        self._rule_states: dict[str, RuleState] = {}
        self._group_states: dict[str, GroupState] = {}
        self._timers: dict[str, CALLBACK_TYPE] = {}

        self._unsub_states: CALLBACK_TYPE | None = None
        self._tracked: frozenset[str] = frozenset()

    @property
    def _config(self) -> ConfigDocument:
        """Immer der aktuelle Stand.

        Der Store ersetzt sein Dokument beim Laden; eine festgehaltene
        Referenz waere nach einem Neustart der Integration veraltet.
        """
        return self._config_store.document

    # -- Lebenszyklus ----------------------------------------------------

    async def async_start(self, *, active_rules: Mapping[str, datetime] | None = None) -> None:
        """Nimmt die Ueberwachung auf.

        ``active_rules`` sind die aus der Datenbank wiederhergestellten
        Meldungen: Regel-Kennung und Beginn. Sie muessen vor der ersten
        Auswertung in den Regelzustand einfliessen, sonst haelt die Engine
        jede Regel fuer unerfuellt und beendet nichts mehr.
        """
        self.async_refresh_tracking()
        self.async_adopt_active(active_rules or {})
        self.async_restore_timing()
        await self.async_evaluate_all(skip_unavailable=True)

    async def async_stop(self) -> None:
        if self._unsub_states is not None:
            self._unsub_states()
            self._unsub_states = None
        self._tracked = frozenset()
        self._cancel_all_timers()

    @callback
    def async_refresh_tracking(self) -> None:
        """Abonniert genau die Entities, von denen Regeln abhaengen.

        Wird nach jeder Konfigurationsaenderung aufgerufen. Bleibt die Menge
        gleich, passiert nichts: ein unnoetiges Neuabonnieren wuerde nur
        Arbeit erzeugen.

        Dazu gehoeren auch Entities, die nur in einer Teilbedingung vorkommen
        und selbst nicht uebernommen sind.
        """
        # Zuerst aufraeumen, was zu keiner Regel und Gruppe mehr gehoert --
        # auch wenn die Menge der Entities gleich bleibt: wer eine von zwei
        # Regeln einer Entity loescht, aendert sie nicht.
        for key in list(self._timers):
            if key not in self._config.rules and key not in self._config.groups:
                self._cancel_timer(key)
        for rule_id in list(self._rule_states):
            if rule_id not in self._config.rules:
                del self._rule_states[rule_id]
        for group_id in list(self._group_states):
            if group_id not in self._config.groups:
                del self._group_states[group_id]

        gewuenscht = self._config.tracked_entity_ids
        if gewuenscht == self._tracked:
            return

        if self._unsub_states is not None:
            self._unsub_states()
            self._unsub_states = None

        if gewuenscht:
            self._unsub_states = async_track_state_change_event(
                self._hass, list(gewuenscht), self._handle_state_event
            )

        self._tracked = gewuenscht
        _LOGGER.debug("Ueberwache %s Entities", len(gewuenscht))

    @callback
    def async_adopt_active(self, active_rules: Mapping[str, datetime]) -> None:
        """Uebernimmt wiederhergestellte Meldungen in den Regelzustand.

        Nach einem Neustart holt die Notification-Engine die noch offenen
        Meldungen aus der Datenbank. Der Regelzustand dagegen beginnt bei
        null -- und damit hielt die Engine jede Regel fuer unerfuellt. Sie
        beendet eine Meldung aber nur, wenn die Bedingung *vorher* erfuellt
        war. Faellt die Bedingung waehrend des Neustarts oder kurz danach
        weg, geschah deshalb gar nichts: die Meldung blieb stehen, bis ihre
        Bedingung zufaellig noch einmal zutraf und wieder entfiel.

        Beobachtet an einem Fensterkontakt, der nach einem Neustart fast
        zwei Tage lang als offen gemeldet wurde, obwohl das Fenster eine
        Minute nach dem Start geschlossen worden war.

        Uebernommen wird auch der Beginn: die Wartezeit einer Zeitbedingung
        soll nach einem Neustart nicht von vorn laufen (Spezifikation 37).
        """
        for rule_id, beginn in active_rules.items():
            rule = self._config.rules.get(rule_id)
            if rule is None:
                # Die Regel wurde entfernt, waehrend die Meldung lief. Die
                # Konfigurationsebene raeumt solche Meldungen auf.
                continue

            zustand = self._state_for(rule)
            zustand.phase = Phase.SATISFIED
            zustand.condition_since = beginn
            zustand.satisfied_at = beginn

            snapshot = self._snapshot(rule.entity_id)
            if snapshot is not None:
                self._seed_states(rule, snapshot, zustand)

            # Bei einer Gruppe muss auch die sichtbare Stufe wieder stimmen,
            # sonst gilt der naechste Stufenwechsel als erster und die alte
            # Stufe wird nie beendet.
            if rule.group_id is not None and rule.level is not None:
                gruppe = self._group_states.setdefault(
                    rule.group_id, GroupState(group_id=rule.group_id)
                )
                gruppe.active_level = rule.level

    @callback
    def async_restore_timing(self) -> None:
        """Setzt Zeitbedingungen nach einem Neustart auf den echten Beginn.

        Ohne das begaenne jede Wartezeit beim Start von vorn: ein seit 10:00
        offenes Fenster mit einer 15-Minuten-Regel wuerde nach einem Neustart
        um 10:10 erst um 10:25 melden statt um 10:15.

        Grundlage ist ``last_changed`` der Entity. Liegt die Bedingung schon
        laenger an als die Wartezeit, entsteht die Notification sofort
        (Spezifikation 37).
        """
        for entity_id in self._config.monitored_entity_ids:
            snapshot = self._snapshot(entity_id)
            if snapshot is None:
                continue

            for rule in self._all_rules_for(entity_id):
                if not rule.enabled or not rule.duration_seconds:
                    continue
                if not hold_met(rule, snapshot, snapshots=self._snapshots_for(rule)):
                    continue

                zustand = self._state_for(rule)
                if zustand.condition_since is None:
                    zustand.condition_since = snapshot.last_changed
                    self._seed_states(rule, snapshot, zustand)
                    zustand.phase = Phase.PENDING

    @callback
    def async_seed_rule_states(self) -> None:
        """Gibt neuen Regeln den aktuellen Zustand ihrer Entity als Ausgangspunkt.

        Eine Flankenregel (*Zustand aendert sich zu*) vergleicht den neuen mit
        dem zuletzt gesehenen Zustand. Ohne Ausgangspunkt gibt es keinen
        Vergleich: die erste Auswertung diente bisher nur dazu, ihn zu setzen,
        und die Flanke, die sie ausgeloest hat, ging dabei verloren. Wer eine
        Regel anlegte und sie gleich ausprobierte, sah nichts.

        Gesetzt wird ausschliesslich ``last_state``. Ausgewertet wird hier
        nicht; das uebernimmt ``async_evaluate_saved`` fuer die Regeln, die
        gerade gespeichert wurden.

        Liegt der Zustand bereits im Zielzustand, entsteht *keine* Meldung --
        richtig so: es hat kein Wechsel stattgefunden.
        """
        for entity_id in self._config.monitored_entity_ids:
            snapshot = None
            for rule in self._all_rules_for(entity_id):
                zustand = self._state_for(rule)
                if zustand.last_state is not None:
                    continue
                if snapshot is None:
                    snapshot = self._snapshot(entity_id)
                    if snapshot is None:
                        break
                self._seed_states(rule, snapshot, zustand)

    @callback
    def async_evaluate_saved(
        self, *, rule_ids: Iterable[str] = (), group_ids: Iterable[str] = ()
    ) -> None:
        """Wertet gerade gespeicherte Regeln sofort gegen den Ist-Zustand aus.

        Bisher wartete eine neue Regel auf den naechsten Zustandswechsel ihrer
        Entity. Lag die Bedingung beim Speichern schon an und blieb sie
        stehen, entstand keine Meldung -- beobachtet an einem Dock, dessen
        leerer Wassertank erst beim naechsten Neustart gemeldet wurde, Stunden
        spaeter.

        Beim Bearbeiten beendet der Aufrufer die laufende Meldung. Der
        mitgefuehrte Zustand stand danach aber weiter auf *erfuellt*, und die
        Auswertung sah keinen Anlass fuer eine neue. Er wird deshalb
        verworfen und neu aufgebaut.

        Eine Zeitbedingung zaehlt wie nach einem Neustart ab ``last_changed``
        der Entity (Spezifikation 37): ein seit zehn Minuten offenes Fenster
        meldet mit einer 15-Minuten-Regel nach fuenf weiteren Minuten.
        Ausgenommen sind Flankenregeln. Bei ihnen hat kein Wechsel
        stattgefunden, seit es die Regel gibt.

        Gruppenmitglieder werden ueber ihre Gruppe ausgewertet; fuer sie sind
        ``group_ids`` zu uebergeben, nachdem die Gruppe vergessen wurde.
        """
        betroffen: set[str] = set()
        entity_ids: set[str] = set()

        for rule_id in rule_ids:
            regel = self._config.rules.get(rule_id)
            if regel is None or regel.group_id is not None:
                continue
            self._cancel_timer(rule_id)
            self._rule_states.pop(rule_id, None)
            betroffen.add(rule_id)
            entity_ids.add(regel.entity_id)

        for group_id in group_ids:
            gruppe = self._config.groups.get(group_id)
            if gruppe is None:
                continue
            self._cancel_timer(group_id)
            self._group_states.pop(group_id, None)
            betroffen.update(regel.rule_id for regel in gruppe.rules)
            entity_ids.add(gruppe.entity_id)

        jetzt = dt_util.utcnow()
        for entity_id in entity_ids:
            snapshot = self._snapshot(entity_id)
            if snapshot is None:
                continue

            for regel in self._all_rules_for(entity_id):
                if regel.rule_id not in betroffen:
                    continue
                zustand = self._state_for(regel)
                self._seed_states(regel, snapshot, zustand)
                if (
                    regel.enabled
                    and regel.duration_seconds
                    and regel.kind is not ConditionKind.STATE_CHANGED_TO
                    and hold_met(regel, snapshot, snapshots=self._snapshots_for(regel))
                ):
                    zustand.condition_since = snapshot.last_changed
                    zustand.phase = Phase.PENDING

            self._evaluate_entity(entity_id, jetzt)

    @callback
    def async_reconsider(self, rule_ids: Iterable[str]) -> None:
        """Bewertet Regeln erneut, ohne ihren mitgefuehrten Zustand zu verwerfen.

        Gebraucht, wenn eine von Hand deaktivierte Meldung wieder aktiviert
        wird. Der Aufrufer hat den Regelzustand zuvor auf *erfuellt* gesetzt
        (``async_adopt_active``); diese Auswertung entscheidet dann, ob die
        Bedingung noch anliegt. Tut sie es nicht, gilt die Regel als gerade
        entfallen und die wieder aufgenommene Meldung endet sofort -- statt
        ohne Bedingung stehen zu bleiben.

        Anders als ``async_evaluate_saved`` wird hier nichts vergessen: dort
        beginnt eine Regel neu, hier soll sie gerade an ihren Zustand
        erinnert werden.
        """
        jetzt = dt_util.utcnow()
        entity_ids: set[str] = set()

        for rule_id in rule_ids:
            regel = self._config.rules.get(rule_id)
            if regel is not None:
                entity_ids.add(regel.entity_id)

        for entity_id in entity_ids:
            self._evaluate_entity(entity_id, jetzt)

    def _all_rules_for(self, entity_id: str) -> list[Rule]:
        """Alle Regeln einer Entity, auch die aus Gruppen."""
        return [rule for rule in self._config.rules.values() if rule.entity_id == entity_id]

    def _seed_states(self, rule: Rule, snapshot: EntitySnapshot, state: RuleState) -> None:
        """Setzt den Ausgangspunkt der Flankenerkennung, auch fuer Partner.

        Eine Flankenbedingung vergleicht den neuen mit dem zuletzt gesehenen
        Zustand. Ohne Ausgangspunkt gibt es keinen Vergleich -- und zwar fuer
        jede beteiligte Entity einzeln, nicht nur fuer die der Regel.
        """
        state.last_state = snapshot.state
        state.last_states[snapshot.entity_id] = snapshot.state

        for bedingung in rule.extra_conditions:
            if bedingung.entity_id is None or bedingung.entity_id == snapshot.entity_id:
                continue
            weitere = self._snapshot(bedingung.entity_id)
            if weitere is not None:
                state.last_states[bedingung.entity_id] = weitere.state

    def _state_for(self, rule: Rule) -> RuleState:
        """Der mitgefuehrte Zustand einer Regel, egal ob einzeln oder in Gruppe."""
        if rule.group_id is not None:
            gruppe = self._group_states.setdefault(
                rule.group_id, GroupState(group_id=rule.group_id)
            )
            return gruppe.rule_states.setdefault(rule.rule_id, RuleState(rule_id=rule.rule_id))
        return self._rule_states.setdefault(rule.rule_id, RuleState(rule_id=rule.rule_id))

    # -- Ereignisse ------------------------------------------------------

    @callback
    def _handle_state_event(self, event: Event[EventStateChangedData]) -> None:
        entity_id = event.data["entity_id"]
        if event.data["new_state"] is None:
            # Entity wurde entfernt; das behandelt die Konfigurationsebene.
            return

        jetzt = dt_util.utcnow()
        for betroffen in self._affected_entities(entity_id):
            self._evaluate_entity(betroffen, jetzt)

    def _affected_entities(self, entity_id: str) -> set[str]:
        """Die Entities, deren Regeln dieser Wechsel beruehrt.

        Meist genau die gewechselte selbst. Kommt sie aber in der
        Teilbedingung einer Regel vor, die einer anderen Entity gehoert, muss
        auch diese neu bewertet werden -- sonst entstuende die Meldung erst,
        wenn sich zufaellig auch die eigene Entity wieder aendert.
        """
        return {
            rule.entity_id
            for rule in self._config.rules.values()
            if entity_id in rule.referenced_entity_ids
        }

    @callback
    def _handle_timer(self, key: str, entity_id: str) -> None:
        """Ausloeser einer Zeitbedingung oder einer automatischen Enddauer."""
        self._timers.pop(key, None)
        self._evaluate_entity(entity_id, dt_util.utcnow())

    # -- Auswertung ------------------------------------------------------

    async def async_evaluate_all(self, *, skip_unavailable: bool = False) -> None:
        """Wertet alle ueberwachten Entities einmal aus.

        Wird beim Start und nach dem Ende einer Pause gebraucht
        (Spezifikation 43). Im laufenden Betrieb geschieht nichts dergleichen.

        ``skip_unavailable`` ueberspringt Entities ohne belastbaren Zustand.
        Beim Start ist das wichtig: die Integrationen sind dann noch am
        Hochfahren, und ein voruebergehendes ``unavailable`` wuerde eine
        wiederhergestellte Meldung beenden, die Sekunden spaeter mit neuem
        Beginn wieder entstuende. Ein Zustandswechsel im laufenden Betrieb ist
        dagegen eine echte Aussage und beendet die Meldung weiterhin.
        """
        jetzt = dt_util.utcnow()
        for entity_id in self._config.monitored_entity_ids:
            if skip_unavailable:
                snapshot = self._snapshot(entity_id)
                if snapshot is None or str(snapshot.state).lower() in UNAVAILABLE_STATES:
                    continue
            self._evaluate_entity(entity_id, jetzt)

    @callback
    def _evaluate_entity(self, entity_id: str, now: datetime) -> None:
        """Wertet alle Regeln einer Entity aus und stoesst die Absichten an.

        Die Auswertung selbst ist synchron und guenstig. Nur wenn sich
        tatsaechlich etwas aendert, entsteht eine Aufgabe: bei einem
        Messwert ohne Folgen faellt keine Arbeit an.
        """
        if self._config.settings.paused:
            return

        snapshot = self._snapshot(entity_id)
        if snapshot is None:
            return

        absichten: list[NotificationIntent] = []
        absichten.extend(self._evaluate_groups(entity_id, snapshot, now))
        absichten.extend(self._evaluate_single_rules(entity_id, snapshot, now))

        if absichten:
            self._hass.async_create_task(self._dispatch(absichten))

    def _evaluate_groups(
        self, entity_id: str, snapshot: EntitySnapshot, now: datetime
    ) -> list[NotificationIntent]:
        absichten: list[NotificationIntent] = []

        for group in self._groups_for(entity_id):
            try:
                zustand = self._group_states.setdefault(
                    group.group_id, GroupState(group_id=group.group_id)
                )
                ergebnis = evaluate_group(group, snapshot, zustand, now)
                absichten.extend(intents_for_group(group, snapshot, ergebnis))

                faellig = [
                    auswertung.fire_at
                    for auswertung in ergebnis.evaluations.values()
                    if auswertung.fire_at is not None
                ]
                self._schedule(group.group_id, entity_id, min(faellig) if faellig else None)
            except Exception:
                # Ein Fehler in einer Gruppe darf die uebrigen Regeln nicht
                # anhalten (Spezifikation 82).
                _LOGGER.exception("Fehler beim Auswerten der Regelgruppe %s", group.group_id)

        return absichten

    def _evaluate_single_rules(
        self, entity_id: str, snapshot: EntitySnapshot, now: datetime
    ) -> list[NotificationIntent]:
        absichten: list[NotificationIntent] = []

        for rule in self._single_rules_for(entity_id):
            try:
                ergebnis = evaluate_rule(
                    rule, snapshot, self._state_for(rule), now, snapshots=self._snapshots_for(rule)
                )
                absichten.extend(intents_for_rule(rule, snapshot, ergebnis))
                self._schedule(rule.rule_id, entity_id, ergebnis.fire_at)
            except Exception:
                _LOGGER.exception("Fehler beim Auswerten der Regel %s", rule.rule_id)

        return absichten

    # -- Konfigurationsaenderungen ---------------------------------------

    @callback
    def async_forget_rules(
        self, rule_ids: Iterable[str], reason: CloseReason
    ) -> list[NotificationIntent]:
        """Beendet die Notifications entfernter oder abgeschalteter Regeln.

        Wird beim Deaktivieren einer Regel und beim Entfernen oder Ersetzen
        einer Entity gebraucht (Spezifikation 66, 77, 78).
        """
        absichten: list[NotificationIntent] = []

        for rule_id in rule_ids:
            self._cancel_timer(rule_id)
            zustand = self._rule_states.pop(rule_id, None)
            if zustand is None or not zustand.is_satisfied:
                continue
            regel = self._config.rules.get(rule_id)
            if regel is None:
                continue
            snapshot = self._snapshot(regel.entity_id)
            if snapshot is None:
                continue
            absichten.append(
                NotificationIntent(
                    kind=IntentKind.STOP,
                    rule=regel,
                    snapshot=snapshot,
                    reason=reason,
                )
            )

        return absichten

    @callback
    def async_forget_group(self, group_id: str) -> None:
        self._cancel_timer(group_id)
        self._group_states.pop(group_id, None)

    # -- Hilfsmittel -----------------------------------------------------

    def _groups_for(self, entity_id: str) -> list[RuleGroup]:
        return [group for group in self._config.groups.values() if group.entity_id == entity_id]

    def _single_rules_for(self, entity_id: str) -> list[Rule]:
        """Alle Regeln der Entity, die zu keiner Gruppe gehoeren.

        Gruppenmitglieder werden ueber ihre Gruppe ausgewertet, damit die
        Eskalationslogik greift.
        """
        return [
            rule
            for rule in self._config.rules.values()
            if rule.entity_id == entity_id and rule.group_id is None
        ]

    def _snapshots_for(self, rule: Rule) -> dict[str, EntitySnapshot] | None:
        """Die Momentaufnahmen der weiteren Entities einer Regel.

        Nur fuer verknuepfte Regeln: eine Regel mit einer einzigen Bedingung
        braucht ausser ihrer eigenen Entity nichts und soll auch keine
        Registry-Abfrage ausloesen.
        """
        if not rule.is_combined:
            return None

        mappe: dict[str, EntitySnapshot] = {}
        for entity_id in rule.referenced_entity_ids:
            schnappschuss = self._snapshot(entity_id)
            if schnappschuss is not None:
                mappe[entity_id] = schnappschuss
        return mappe

    def _snapshot(self, entity_id: str) -> EntitySnapshot | None:
        """Baut die HA-freie Momentaufnahme fuer die Auswertung."""
        state = self._hass.states.get(entity_id)
        if state is None:
            return None

        registry = er.async_get(self._hass)
        eintrag = registry.async_get(entity_id)
        device_id = eintrag.device_id if eintrag else None
        area_id = eintrag.area_id if eintrag else None

        # Faellt die Entity nicht selbst in einen Bereich, gilt der Bereich
        # ihres Geraets.
        if area_id is None and device_id is not None:
            geraet = dr.async_get(self._hass).async_get(device_id)
            area_id = geraet.area_id if geraet else None

        return EntitySnapshot(
            entity_id=entity_id,
            state=state.state,
            last_changed=state.last_changed,
            attributes=state.attributes,
            name=state.name,
            unit=state.attributes.get("unit_of_measurement"),
            device_id=device_id,
            area_id=area_id,
        )

    @callback
    def _schedule(self, key: str, entity_id: str, fire_at: datetime | None) -> None:
        """Setzt oder loescht den Timer einer Regel beziehungsweise Gruppe."""
        self._cancel_timer(key)
        if fire_at is None:
            return

        @callback
        def _ausloesen(_now: datetime) -> None:
            self._handle_timer(key, entity_id)

        self._timers[key] = async_track_point_in_utc_time(self._hass, _ausloesen, fire_at)

    @callback
    def _cancel_timer(self, key: str) -> None:
        unsub = self._timers.pop(key, None)
        if unsub is not None:
            unsub()

    @callback
    def _cancel_all_timers(self) -> None:
        for key in list(self._timers):
            self._cancel_timer(key)
