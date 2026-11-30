"""Las subidas de archivos tienen un tope, y se corta antes de leerlo todo.

Dos problemas distintos, el mismo arreglo:

  - routers/evidencias.py hacia `archivo.file.read()` sin ningun tope: una
    subida de cualquier tamano entraba entera. Es el endpoint que acepta
    PDFs, asi que ni la extension lo acotaba;
  - almacen_fotos.py (unidades, combustible, inventario) si tenia tope de
    8 MB, pero lo comprobaba DESPUES de `read()`: el archivo completo pasaba
    por memoria y recien entonces se rechazaba. Un envio de 2 GB son 2 GB de
    memoria del servidor antes del 400.

Ahora los dos usan el mismo lector, que va en trozos y corta en cuanto se
pasa del tope. Y el tope es uno solo, no dos criterios para lo mismo.
"""
import io
import os

import pytest

from app import almacen_fotos, models
from .conftest import (
    cabecera_de, crear_cliente, crear_plan, crear_rol, crear_usuario, crear_zona,
)

TOPE = almacen_fotos.MAX_BYTES


@pytest.fixture
def oficina(db):
    rol = crear_rol(db, "oficina", "atencion_cliente", modulos=("panel.clientes_fibra",))
    return crear_usuario(db, "oficina@wisp.test", models.RolUsuario.atencion_cliente, rol)


@pytest.fixture
def cliente(db):
    return crear_cliente(db, crear_zona(db), crear_plan(db))


def _subir(client, usuario, cliente_id, datos, nombre="foto.jpg"):
    return client.post(
        "/api/evidencias",
        data={"tipo": "instalacion", "cliente_id": str(cliente_id)},
        files={"archivo": (nombre, datos, "image/jpeg")},
        headers=cabecera_de(usuario),
    )


# -- El tope en evidencias ----------------------------------------------------

def test_una_subida_mayor_que_el_tope_se_rechaza(
    client_evidencias, oficina, cliente,
):
    r = _subir(client_evidencias, oficina, cliente.id, b"x" * (TOPE + 1024))
    assert r.status_code == 413, r.text


def test_la_subida_rechazada_no_deja_fila_ni_archivo(
    client_evidencias, oficina, cliente, db,
):
    r = _subir(client_evidencias, oficina, cliente.id, b"x" * (TOPE + 1024))
    assert r.status_code == 413
    assert db.query(models.Evidencia).count() == 0, "no puede quedar registrada"


def test_una_foto_normal_sigue_entrando(client_evidencias, oficina, cliente, db):
    r = _subir(client_evidencias, oficina, cliente.id, b"\xff\xd8\xff\xe0 foto chica")
    assert r.status_code == 201, r.text
    fila = db.query(models.Evidencia).one()
    assert os.path.isfile(fila.ruta_archivo)
    os.remove(fila.ruta_archivo)


def test_una_foto_justo_en_el_tope_entra(client_evidencias, oficina, cliente, db):
    """El tope es el ultimo byte valido, no el primero invalido."""
    r = _subir(client_evidencias, oficina, cliente.id, b"x" * TOPE)
    assert r.status_code == 201, r.text
    fila = db.query(models.Evidencia).one()
    os.remove(fila.ruta_archivo)


def test_un_archivo_vacio_se_rechaza(client_evidencias, oficina, cliente):
    r = _subir(client_evidencias, oficina, cliente.id, b"")
    assert r.status_code == 400, r.text


def test_la_extension_sigue_filtrandose(client_evidencias, oficina, cliente):
    """Regresion: el tope no puede haberse comido la comprobacion de antes."""
    r = _subir(client_evidencias, oficina, cliente.id, b"MZ\x90", nombre="virus.exe")
    assert r.status_code == 400, r.text


def test_el_pdf_de_un_comprobante_sigue_valiendo(
    client_evidencias, oficina, cliente, db,
):
    r = _subir(client_evidencias, oficina, cliente.id, b"%PDF-1.4 recibo", "r.pdf")
    assert r.status_code == 201, r.text
    os.remove(db.query(models.Evidencia).one().ruta_archivo)


# -- El lector acotado: corta antes de leerlo todo ---------------------------

def test_el_lector_corta_en_cuanto_se_pasa():
    from fastapi import HTTPException

    class ArchivoFalso:
        """Cuenta cuanto se le ha leido de verdad."""

        def __init__(self, total):
            self.datos = io.BytesIO(b"y" * total)
            self.leido = 0

        def read(self, n=-1):
            trozo = self.datos.read(n)
            self.leido += len(trozo)
            return trozo

    # Diez veces el tope: si se leyera entero, `leido` acabaria en 10x.
    falso = ArchivoFalso(TOPE * 10)
    subida = type("Subida", (), {"file": falso, "filename": "grande.jpg"})()

    with pytest.raises(HTTPException) as e:
        almacen_fotos.leer_acotado(subida)
    assert e.value.status_code == 413

    assert falso.leido <= TOPE + 1024 * 1024, (
        "se leyeron %d bytes para rechazar algo que se pasa en el byte %d: "
        "el tope tiene que cortar, no comprobar al final" % (falso.leido, TOPE)
    )


def test_el_lector_devuelve_lo_que_cabe():
    subida = type("Subida", (), {
        "file": io.BytesIO(b"z" * 1024), "filename": "chica.jpg",
    })()
    assert almacen_fotos.leer_acotado(subida) == b"z" * 1024


def test_el_tope_es_uno_solo():
    """Que no vuelva a haber dos criterios para lo mismo."""
    from app.routers import evidencias

    assert evidencias.MAX_BYTES is almacen_fotos.MAX_BYTES
    assert almacen_fotos.MAX_BYTES == 8 * 1024 * 1024
