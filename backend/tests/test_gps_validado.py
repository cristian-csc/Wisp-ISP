"""El servidor no se cree el GPS que le manda el movil.

POST /api/jornadas/ping guarda el recorrido de una vendedora de campo, y ese
recorrido es la prueba sobre la que ella misma presenta despues su reclamo de
pasajes, que la administracion paga. Los commits que anadieron "precision y
hora real de captura" dejaron los dos campos sin validar: el movil mandaba el
valor que quisiera y el servidor lo escribia tal cual. Y el orden del
recorrido usa coalesce(capturado_en, registrado_en), asi que la hora que
afirma el movil decide hasta la forma del trazo.

Lo que se puede comprobar y lo que no, dicho claro: la precision la afirma el
aparato y no hay forma de verificarla desde el servidor. Lo que si se puede
es rechazar lo imposible —horas futuras, horas anteriores al inicio de la
jornada, precisiones negativas o absurdas, coordenadas fuera del planeta— y
conservar `registrado_en`, que lo pone el servidor y el movil no toca.
"""
from datetime import datetime, timedelta, timezone

import pytest

from app import models
from .conftest import cabecera_de, crear_rol, crear_usuario, crear_zona

PING = "/api/jornadas/ping"


@pytest.fixture
def vendedora(db):
    rol = crear_rol(db, "vendedora", "vendedor_campo", modulos=("movil.jornada",))
    return crear_usuario(db, "vendedora@wisp.test", models.RolUsuario.vendedor_campo, rol)


@pytest.fixture
def jornada(db, vendedora):
    """Una jornada activa, iniciada hace dos horas."""
    j = models.JornadaVendedor(
        vendedor_id=vendedora.id,
        zona_id=crear_zona(db).id,
        lat_inicio=-15.49,
        lng_inicio=-70.13,
        estado=models.EstadoJornada.activa,
        iniciado_en=datetime.now(timezone.utc) - timedelta(hours=2),
    )
    db.add(j)
    db.commit()
    db.refresh(j)
    return j


def _ping(client, vendedora, **extra):
    cuerpo = {"lat": -15.4942, "lng": -70.1322}
    cuerpo.update(extra)
    return client.post(PING, json=cuerpo, headers=cabecera_de(vendedora))


def _iso(dt):
    return dt.isoformat()


# -- La hora de captura ------------------------------------------------------

def test_una_hora_de_captura_en_el_futuro_se_rechaza(
    client_jornadas, vendedora, jornada,
):
    futuro = datetime.now(timezone.utc) + timedelta(hours=3)
    r = _ping(client_jornadas, vendedora, capturado_en=_iso(futuro))
    assert r.status_code in (400, 422), r.text


def test_un_adelanto_de_segundos_del_reloj_del_movil_se_tolera(
    client_jornadas, vendedora, jornada,
):
    """El reloj de un telefono no esta al segundo con el del servidor; un
    margen pequeno no es una falsificacion."""
    casi_ahora = datetime.now(timezone.utc) + timedelta(seconds=20)
    r = _ping(client_jornadas, vendedora, capturado_en=_iso(casi_ahora))
    assert r.status_code == 200, r.text


def test_una_hora_anterior_al_inicio_de_la_jornada_se_rechaza(
    client_jornadas, vendedora, jornada,
):
    """Un punto de esta jornada no puede ser de antes de que empezara."""
    antes = jornada.iniciado_en - timedelta(hours=1)
    r = _ping(client_jornadas, vendedora, capturado_en=_iso(antes))
    assert r.status_code in (400, 422), r.text


def test_una_hora_de_captura_dentro_de_la_jornada_vale(
    client_jornadas, vendedora, jornada, db,
):
    """El caso legitimo: un punto guardado sin senal y sincronizado despues."""
    hace_una_hora = datetime.now(timezone.utc) - timedelta(hours=1)
    r = _ping(client_jornadas, vendedora, capturado_en=_iso(hace_una_hora))
    assert r.status_code == 200, r.text
    assert db.query(models.UbicacionVendedor).count() == 1


def test_sin_hora_de_captura_sigue_entrando(client_jornadas, vendedora, jornada, db):
    """Un APK viejo no manda el campo y su punto tiene que guardarse igual."""
    r = _ping(client_jornadas, vendedora)
    assert r.status_code == 200, r.text
    assert db.query(models.UbicacionVendedor).one().capturado_en is None


def test_la_hora_de_recepcion_la_pone_el_servidor(
    client_jornadas, vendedora, jornada, db,
):
    """registrado_en es lo unico del punto que el movil no puede tocar, y es
    lo que hace que una hora de captura falseada se pueda contrastar."""
    hace_una_hora = datetime.now(timezone.utc) - timedelta(hours=1)
    r = _ping(client_jornadas, vendedora, capturado_en=_iso(hace_una_hora))
    assert r.status_code == 200, r.text
    fila = db.query(models.UbicacionVendedor).one()
    assert fila.registrado_en is not None
    assert fila.capturado_en is not None


# -- La precision ------------------------------------------------------------

def test_una_precision_negativa_se_rechaza(client_jornadas, vendedora, jornada):
    r = _ping(client_jornadas, vendedora, precision_m=-5)
    assert r.status_code in (400, 422), r.text


def test_una_precision_absurda_se_rechaza(client_jornadas, vendedora, jornada):
    """50 km no es una precision de GPS, es un valor inventado."""
    r = _ping(client_jornadas, vendedora, precision_m=50000)
    assert r.status_code in (400, 422), r.text


def test_una_precision_razonable_se_guarda(client_jornadas, vendedora, jornada, db):
    r = _ping(client_jornadas, vendedora, precision_m=12.5)
    assert r.status_code == 200, r.text
    assert db.query(models.UbicacionVendedor).one().precision_m == 12.5


def test_una_precision_mala_pero_posible_se_guarda(
    client_jornadas, vendedora, jornada, db,
):
    """Bajo techo el GPS da cientos de metros. Eso es un dato malo, no falso:
    se guarda, y que el panel lo marque."""
    r = _ping(client_jornadas, vendedora, precision_m=400)
    assert r.status_code == 200, r.text


# -- Las coordenadas ---------------------------------------------------------

@pytest.mark.parametrize("lat,lng", [
    (95.0, -70.13),      # latitud imposible
    (-15.49, 200.0),     # longitud imposible
    (-91.0, 0.0),
])
def test_coordenadas_fuera_del_planeta_se_rechazan(
    client_jornadas, vendedora, jornada, lat, lng,
):
    r = client_jornadas.post(
        PING, json={"lat": lat, "lng": lng}, headers=cabecera_de(vendedora),
    )
    assert r.status_code in (400, 422), r.text


def test_juliaca_sigue_siendo_una_coordenada_valida(
    client_jornadas, vendedora, jornada,
):
    r = client_jornadas.post(
        PING, json={"lat": -15.4942, "lng": -70.1322},
        headers=cabecera_de(vendedora),
    )
    assert r.status_code == 200, r.text


# -- Lo que ya funcionaba no se rompe ---------------------------------------

def test_el_reenvio_del_mismo_punto_no_lo_duplica(
    client_jornadas, vendedora, jornada, db,
):
    """La sincronizacion del movil reenvia puntos; eso ya estaba resuelto por
    (jornada, capturado_en) y la validacion no puede haberlo roto."""
    momento = _iso(datetime.now(timezone.utc) - timedelta(minutes=30))
    primero = _ping(client_jornadas, vendedora, capturado_en=momento)
    segundo = _ping(client_jornadas, vendedora, capturado_en=momento)
    assert primero.status_code == 200 and segundo.status_code == 200
    assert db.query(models.UbicacionVendedor).count() == 1


def test_sin_jornada_activa_no_se_guarda_ningun_punto(client_jornadas, vendedora):
    r = _ping(client_jornadas, vendedora)
    assert r.status_code == 400, r.text
