"""Momentos con zona horaria, en un solo sitio.

Existe por un fallo concreto y repetido. Las columnas de fecha del proyecto
son DateTime(timezone=True), y eso significa:

  - en PostgreSQL devuelven un datetime CON zona;
  - en SQLite devuelven un datetime SIN zona.

Comparar uno con zona contra uno sin zona es TypeError en Python. Como las
pruebas corren sobre SQLite, ese TypeError no aparece en la suite y si
aparece en produccion: la peor combinacion posible. Es el hallazgo N-1, y se
arreglo como caso suelto cada vez que aparecio, no como norma, asi que volvio
a aparecer.

La norma es esta: todo momento que salga de la base o entre por una peticion
se pasa por `a_utc()` antes de compararlo o guardarlo, y la hora de "ahora"
se pide a `ahora_utc()`. Asi los dos lados de cualquier comparacion llevan
zona siempre, en las dos bases.
"""
from datetime import datetime, timezone, date
from zoneinfo import ZoneInfo
from typing import Optional

_LIMA = ZoneInfo("America/Lima")


def hoy_lima() -> date:
    """La fecha de HOY en Lima (UTC-5). Es la que cuenta para la caja del día:
    cerca de medianoche no coincide con la del servidor si corre en UTC."""
    return datetime.now(_LIMA).date()


def ahora_utc() -> datetime:
    """El momento actual, con zona. Reemplaza a datetime.utcnow().

    datetime.utcnow() devuelve un datetime SIN zona que representa UTC, que
    es justo la mezcla que produce el fallo; ademas esta marcado como
    obsoleto desde Python 3.12.
    """
    return datetime.now(timezone.utc)


def a_utc(momento: Optional[datetime]) -> Optional[datetime]:
    """El mismo momento, con zona y en UTC. None se devuelve tal cual.

    Un datetime sin zona se interpreta como UTC: es lo que guardan las
    columnas del proyecto y lo que devuelve SQLite.
    """
    if momento is None:
        return None
    if momento.tzinfo is None:
        return momento.replace(tzinfo=timezone.utc)
    return momento.astimezone(timezone.utc)
