"""La base de datos de las pruebas: PostgreSQL, no SQLite.

Hasta el 2026-11-29 toda la suite corria sobre SQLite en memoria. Era rapido
y no pedia Docker, pero la base de las pruebas no era la del sistema, y eso
hizo que la suite en verde dejara de significar lo que parecia:

  - las columnas son DateTime(timezone=True). En PostgreSQL vuelven CON zona
    y en SQLite SIN zona, asi que una comparacion mal hecha entre un valor de
    la base y un datetime sin zona revienta en produccion y pasa en las
    pruebas (hallazgo N-1);
  - los tipos de PostgreSQL —JSONB, los enum nativos, Numeric— se comportan
    distinto que los de SQLite;
  - las restricciones de verdad (UNIQUE parciales con WHERE, ON DELETE
    CASCADE, los indices que sostienen el UNIQUE del cobro doble) no existen
    igual en SQLite, asi que una prueba de "no se puede cobrar dos veces"
    podia pasar sin que la restriccion estuviera;
  - `with_for_update()`, que es lo que sostiene el freno de login, en SQLite
    no bloquea nada.

Como esta montado
-----------------
La base de pruebas se deriva de DATABASE_URL anadiendole el sufijo `_test`,
o se indica entera con TEST_DATABASE_URL. Nunca se toca la base configurada:
hay una comprobacion que se niega a arrancar si el nombre no acaba en
`_test`, porque esto hace DROP y TRUNCATE.

El esquema se crea UNA vez por sesion de pruebas y entre pruebas se vacian
las tablas con TRUNCATE. Crear y tirar 45 tablas 270 veces en PostgreSQL
tarda minutos; truncar tarda milisegundos y deja el mismo estado.
"""
import os

import pytest
from sqlalchemy import create_engine, text
from sqlalchemy.engine import make_url

from app.database import Base

_SUFIJO = "_test"


def url_de_pruebas() -> str:
    """La URL de la base de pruebas, y la comprobacion de que es de pruebas."""
    explicita = os.environ.get("TEST_DATABASE_URL")
    if explicita:
        url = make_url(explicita)
    else:
        from app.config import settings
        url = make_url(settings.DATABASE_URL)
        url = url.set(database=(url.database or "") + _SUFIJO)

    if not url.drivername.startswith("postgresql"):
        raise RuntimeError(
            "Las pruebas corren contra PostgreSQL, no contra %s. "
            "Pon TEST_DATABASE_URL con una URL de PostgreSQL." % url.drivername
        )
    # El seguro. Esto hace TRUNCATE de todas las tablas: si alguien apunta sin
    # darse cuenta a la base de produccion, se la vacia.
    if not (url.database or "").endswith(_SUFIJO):
        raise RuntimeError(
            "La base de pruebas tiene que acabar en '%s' y esta es '%s'. "
            "Esto vacia todas las tablas; no se va a ejecutar contra una base "
            "que no sea de pruebas." % (_SUFIJO, url.database)
        )
    return url.render_as_string(hide_password=False)


def _crear_base_si_falta(url_texto: str) -> None:
    """CREATE DATABASE en la base de mantenimiento, si no existe todavia."""
    url = make_url(url_texto)
    destino = url.database
    mantenimiento = create_engine(
        url.set(database="postgres"), isolation_level="AUTOCOMMIT",
    )
    try:
        with mantenimiento.connect() as con:
            existe = con.execute(
                text("SELECT 1 FROM pg_database WHERE datname = :n"), {"n": destino},
            ).scalar()
            if not existe:
                # El nombre no puede ir como parametro en CREATE DATABASE, y
                # viene de la configuracion, no de una peticion. Aun asi se
                # comprueba, porque esto se concatena.
                if not destino.replace("_", "").isalnum():
                    raise RuntimeError("Nombre de base no valido: %r" % destino)
                con.execute(text('CREATE DATABASE "%s"' % destino))
    finally:
        mantenimiento.dispose()


def preparar_motor():
    """Crea la base si falta, monta el esquema y devuelve el motor."""
    url = url_de_pruebas()
    try:
        _crear_base_si_falta(url)
    except Exception as e:
        pytest.exit(
            "No se pudo preparar la base de pruebas.\n"
            "  %s\n\n"
            "Las pruebas necesitan PostgreSQL. Para levantarlo:\n"
            "  docker compose up -d postgres\n"
            "O apunta a otro con TEST_DATABASE_URL (el nombre debe acabar en "
            "'_test')." % e,
            returncode=1,
        )

    motor = create_engine(url, pool_pre_ping=True)
    Base.metadata.create_all(bind=motor)
    return motor


def vaciar(motor) -> None:
    """Deja todas las tablas vacias y los contadores de id en 1.

    Un solo TRUNCATE con todas las tablas: asi las claves ajenas no estorban
    y es una sola ida y vuelta a la base.
    """
    tablas = [t.name for t in Base.metadata.sorted_tables]
    if not tablas:
        return
    lista = ", ".join('"%s"' % t for t in tablas)
    with motor.begin() as con:
        con.execute(text("TRUNCATE %s RESTART IDENTITY CASCADE" % lista))
