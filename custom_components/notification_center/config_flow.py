"""Config Flow und Options Flow des Notification Centers.

Der Config Flow ist bewusst leer: es gibt genau eine globale Instanz
(Spezifikation 4), und die eigentliche Einrichtung passiert im Panel
(Spezifikation 67).

Der Options Flow bietet die globalen Einstellungen auch ausserhalb des Panels
an. Die Werte liegen weiterhin ausschliesslich im Konfigurations-Store
(Spezifikation 47); dieser Flow liest und schreibt sie dort, statt eine zweite
Ablage aufzumachen.
"""

from __future__ import annotations

from typing import Any

import voluptuous as vol
from homeassistant.config_entries import (
    ConfigEntry,
    ConfigFlow,
    ConfigFlowResult,
    OptionsFlow,
)
from homeassistant.core import callback
from homeassistant.data_entry_flow import section
from homeassistant.helpers.selector import (
    AreaSelector,
    AreaSelectorConfig,
    BooleanSelector,
    EntitySelector,
    EntitySelectorConfig,
    NumberSelector,
    NumberSelectorConfig,
    NumberSelectorMode,
    SelectOptionDict,
    SelectSelector,
    SelectSelectorConfig,
    SelectSelectorMode,
)

from .const import (
    CONFIG_ENTRY_MINOR_VERSION,
    CONFIG_ENTRY_VERSION,
    DOMAIN,
    MAX_EVENTS_OPTIONS,
    RETENTION_DAYS_OPTIONS,
    RETENTION_DAYS_UNLIMITED,
    SINGLE_INSTANCE_TITLE,
)
from .discovery.engine import SUPPORTED_DOMAINS
from .notifications.models import NotificationType

CONF_RETENTION_DAYS = "retention_days"
CONF_MAX_EVENTS = "max_events"
CONF_ANALYSIS_DAYS = "analysis_days"
CONF_PAUSED = "paused"
CONF_HA_SYSTEM = "ha_system_notifications"
CONF_HA_SYSTEM_TYPE = "ha_system_type"

#: Der aufklappbare Abschnitt "Discovery" und seine Felder.
CONF_DISCOVERY = "discovery"
CONF_DISCOVERY_DOMAINS = "discovery_domains"
CONF_DISCOVERY_ENTITIES = "discovery_excluded_entities"
CONF_DISCOVERY_AREAS = "discovery_excluded_areas"
CONF_DISCOVERY_HIDDEN = "discovery_skip_hidden"
CONF_DISCOVERY_CATEGORIZED = "discovery_skip_categorized"


class NotificationCenterConfigFlow(ConfigFlow, domain=DOMAIN):
    """Legt die einzige Instanz an."""

    VERSION = CONFIG_ENTRY_VERSION
    MINOR_VERSION = CONFIG_ENTRY_MINOR_VERSION

    async def async_step_user(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        # Die Einzelinstanz erzwingt Home Assistant bereits ueber
        # "single_config_entry" im Manifest; hier ist keine Pruefung noetig.
        if user_input is None:
            return self.async_show_form(step_id="user")

        return self.async_create_entry(title=SINGLE_INSTANCE_TITLE, data={})

    @staticmethod
    @callback
    def async_get_options_flow(config_entry: ConfigEntry) -> NotificationCenterOptionsFlow:
        return NotificationCenterOptionsFlow()


class NotificationCenterOptionsFlow(OptionsFlow):
    """Globale Einstellungen (Spezifikation 38, 42)."""

    async def async_step_init(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        runtime = self.config_entry.runtime_data
        settings = runtime.config.settings

        fehler: dict[str, str] = {}
        if user_input is not None and not _discovery_uebernehmen(
            settings, user_input.get(CONF_DISCOVERY)
        ):
            # Ohne einen einzigen Typ fuende die Discovery nichts mehr. Das
            # ist sicher ein Versehen, und es fiele erst viel spaeter auf.
            fehler["base"] = "no_domains"
            user_input = None

        if user_input is not None:
            settings.retention_days = int(user_input[CONF_RETENTION_DAYS])
            settings.max_events = int(user_input[CONF_MAX_EVENTS])
            settings.analysis_days = int(user_input[CONF_ANALYSIS_DAYS])
            settings.ha_system_notifications = bool(user_input[CONF_HA_SYSTEM])
            settings.ha_system_type = str(user_input[CONF_HA_SYSTEM_TYPE])
            await runtime.async_set_paused(bool(user_input[CONF_PAUSED]))
            await runtime.async_apply_system_notifications()
            await runtime.config_store.async_save()

            # Die Einstellungen liegen im Store, nicht in den Optionen des
            # Eintrags. Ein leeres Ergebnis vermeidet eine zweite Ablage.
            return self.async_create_entry(data={})

        return self.async_show_form(
            step_id="init",
            errors=fehler,
            data_schema=vol.Schema(
                {
                    vol.Required(
                        CONF_RETENTION_DAYS, default=str(settings.retention_days)
                    ): _retention_selector(),
                    vol.Required(
                        CONF_MAX_EVENTS, default=str(settings.max_events)
                    ): _max_events_selector(),
                    vol.Required(
                        CONF_ANALYSIS_DAYS, default=settings.analysis_days
                    ): NumberSelector(
                        NumberSelectorConfig(min=1, max=90, mode=NumberSelectorMode.BOX)
                    ),
                    vol.Required(
                        CONF_HA_SYSTEM, default=settings.ha_system_notifications
                    ): BooleanSelector(),
                    vol.Required(
                        CONF_HA_SYSTEM_TYPE, default=settings.ha_system_type
                    ): _type_selector(),
                    vol.Required(CONF_PAUSED, default=settings.paused): BooleanSelector(),
                    # Optional: wer den Abschnitt nicht mitschickt (aeltere
                    # Aufrufer, Tests), aendert an der Discovery nichts.
                    vol.Optional(CONF_DISCOVERY): section(
                        _discovery_schema(settings), {"collapsed": True}
                    ),
                }
            ),
        )


def _discovery_schema(settings: Any) -> vol.Schema:
    """Was die Discovery anbietet (siehe discovery/umfang.py).

    Gezeigt werden die *angebotenen* Typen, gespeichert die ausgeblendeten:
    ein Haken je Typ ist leichter zu lesen als eine Liste von Ausnahmen, und
    ein Typ, den ein spaeteres Update hinzufuegt, ist so von selbst dabei.
    """
    angeboten = [
        domaene
        for domaene in SUPPORTED_DOMAINS
        if domaene not in settings.discovery_excluded_domains
    ]
    return vol.Schema(
        {
            vol.Optional(CONF_DISCOVERY_DOMAINS, default=angeboten): SelectSelector(
                SelectSelectorConfig(
                    options=list(SUPPORTED_DOMAINS),
                    multiple=True,
                    sort=True,
                    translation_key="discovery_domain",
                    mode=SelectSelectorMode.DROPDOWN,
                )
            ),
            vol.Optional(
                CONF_DISCOVERY_AREAS, default=list(settings.discovery_excluded_areas)
            ): AreaSelector(AreaSelectorConfig(multiple=True)),
            vol.Optional(
                CONF_DISCOVERY_ENTITIES, default=list(settings.discovery_excluded_entities)
            ): EntitySelector(EntitySelectorConfig(multiple=True, domain=list(SUPPORTED_DOMAINS))),
            vol.Optional(
                CONF_DISCOVERY_HIDDEN, default=settings.discovery_skip_hidden
            ): BooleanSelector(),
            vol.Optional(
                CONF_DISCOVERY_CATEGORIZED, default=settings.discovery_skip_categorized
            ): BooleanSelector(),
        }
    )


def _discovery_uebernehmen(settings: Any, eingabe: dict[str, Any] | None) -> bool:
    """Schreibt den Abschnitt Discovery in die Einstellungen.

    ``False`` heisst: ungueltig, nichts geschrieben. Fehlt der Abschnitt,
    bleibt alles, wie es ist.
    """
    if eingabe is None:
        return True

    if CONF_DISCOVERY_DOMAINS in eingabe:
        angeboten = set(eingabe[CONF_DISCOVERY_DOMAINS])
        if not angeboten:
            return False
        settings.discovery_excluded_domains = [
            domaene for domaene in SUPPORTED_DOMAINS if domaene not in angeboten
        ]
    if CONF_DISCOVERY_AREAS in eingabe:
        settings.discovery_excluded_areas = sorted(set(eingabe[CONF_DISCOVERY_AREAS]))
    if CONF_DISCOVERY_ENTITIES in eingabe:
        settings.discovery_excluded_entities = sorted(set(eingabe[CONF_DISCOVERY_ENTITIES]))
    if CONF_DISCOVERY_HIDDEN in eingabe:
        settings.discovery_skip_hidden = bool(eingabe[CONF_DISCOVERY_HIDDEN])
    if CONF_DISCOVERY_CATEGORIZED in eingabe:
        settings.discovery_skip_categorized = bool(eingabe[CONF_DISCOVERY_CATEGORIZED])
    return True


def _retention_selector() -> SelectSelector:
    """Aufbewahrungsdauer als Auswahl (Spezifikation 38)."""
    optionen = [
        SelectOptionDict(
            value=str(tage),
            label="unbegrenzt" if tage == RETENTION_DAYS_UNLIMITED else f"{tage} Tage",
        )
        for tage in RETENTION_DAYS_OPTIONS
    ]
    return SelectSelector(SelectSelectorConfig(options=optionen, mode=SelectSelectorMode.DROPDOWN))


def _type_selector() -> SelectSelector:
    """Typ der HA-Systemnachrichten.

    Die Beschriftungen kommen aus den Uebersetzungen der Integration, damit
    die Auswahl in jeder Sprache lesbar ist.
    """
    return SelectSelector(
        SelectSelectorConfig(
            options=[
                str(NotificationType.INFO),
                str(NotificationType.WARNING),
                str(NotificationType.ALARM),
            ],
            translation_key="notification_type",
            mode=SelectSelectorMode.DROPDOWN,
        )
    )


def _max_events_selector() -> SelectSelector:
    """Maximale Ereignisanzahl als Auswahl (Spezifikation 38)."""
    optionen = [
        SelectOptionDict(value=str(anzahl), label=f"{anzahl:n}".replace(",", "."))
        for anzahl in MAX_EVENTS_OPTIONS
    ]
    return SelectSelector(SelectSelectorConfig(options=optionen, mode=SelectSelectorMode.DROPDOWN))
