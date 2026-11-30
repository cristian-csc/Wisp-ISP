"""Quien puede ver y descargar el archivo de fotos de los clientes.

El archivo de evidencias guarda fotos de DNI, fachadas de domicilios y
comprobantes de pago de toda la cartera. Hasta el 2026-11-29 `GET
/api/evidencias` y `GET /api/evidencias/{id}/archivo` solo pedian
get_current_user y no tenian regla en acceso.py: cualquier cuenta del
personal — incluida una de un modulo que no toca clientes — se descargaba el
archivo entero. El POST si estaba declarado, lo que mostraba que la ausencia
era un olvido y no una decision.

Estas pruebas fijan las tres cosas que lo cierran:
  1. hace falta un modulo que lea clientes (_LEER_CLIENTES);
  2. el listado no vuelca el archivo entero: hay que acotar la consulta;
  3. cada descarga queda registrada con quien se la llevo y cuando.
"""
import os

import pytest

from app import models
from .conftest import (
    cabecera_de, crear_cliente, crear_plan, crear_rol, crear_usuario, crear_zona,
)


# ── Montaje comun ────────────────────────────────────────────────────────────

@pytest.fixture
def cliente(db):
    return crear_cliente(db, crear_zona(db), crear_plan(db))


@pytest.fixture
def evidencia(db, cliente, tmp_path):
    """Una foto de verdad en disco: la descarga comprueba el archivo."""
    ruta = tmp_path / "dni.jpg"
    ruta.write_bytes(b"\xff\xd8\xff\xe0 foto del dni")
    fila = models.Evidencia(
        cliente_id=cliente.id,
        tipo=models.TipoEvidencia.instalacion,
        ruta_archivo=str(ruta),
        descripcion="DNI del titular",
    )
    db.add(fila)
    db.commit()
    db.refresh(fila)
    return fila


def _usuario(db, email, modulos, perfil="atencion_cliente"):
    rol = crear_rol(db, email.split("@")[0], perfil, modulos=modulos)
    return crear_usuario(db, email, models.RolUsuario(perfil), rol)


@pytest.fixture
def ajeno(db):
    """Una cuenta real del personal cuyo modulo no tiene nada que ver con
    clientes. Es el caso que importa: no es un intruso, es un empleado."""
    return _usuario(db, "gastos@wisp.test", ("panel.gastos",))


@pytest.fixture
def oficina(db):
    return _usuario(db, "oficina@wisp.test", ("panel.clientes_fibra",))


# ── 1. Hace falta un modulo que lea clientes ─────────────────────────────────

def test_empleado_sin_modulo_de_clientes_no_lista_evidencias(
    client_evidencias, ajeno, cliente,
):
    r = client_evidencias.get(
        f"/api/evidencias?cliente_id={cliente.id}", headers=cabecera_de(ajeno),
    )
    assert r.status_code == 403, r.text


def test_empleado_sin_modulo_de_clientes_no_descarga_la_foto(
    client_evidencias, ajeno, evidencia,
):
    r = client_evidencias.get(
        f"/api/evidencias/{evidencia.id}/archivo", headers=cabecera_de(ajeno),
    )
    assert r.status_code == 403, r.text


def test_sin_sesion_no_se_descarga_nada(client_evidencias, evidencia):
    assert client_evidencias.get(
        f"/api/evidencias/{evidencia.id}/archivo"
    ).status_code == 401


# ── 2. Quien si tiene el modulo sigue trabajando igual ───────────────────────

def test_oficina_lista_las_evidencias_del_cliente(
    client_evidencias, oficina, evidencia, cliente,
):
    r = client_evidencias.get(
        f"/api/evidencias?cliente_id={cliente.id}", headers=cabecera_de(oficina),
    )
    assert r.status_code == 200, r.text
    assert [e["id"] for e in r.json()] == [evidencia.id]


def test_oficina_descarga_la_foto(client_evidencias, oficina, evidencia):
    r = client_evidencias.get(
        f"/api/evidencias/{evidencia.id}/archivo", headers=cabecera_de(oficina),
    )
    assert r.status_code == 200, r.text
    assert r.content == b"\xff\xd8\xff\xe0 foto del dni"


def test_el_tecnico_de_campo_sigue_viendo_las_fotos_de_la_averia(
    client_evidencias, db, cliente,
):
    """movil.averias esta dentro de _LEER_CLIENTES a proposito: el tecnico
    necesita ver la foto de la averia que va a atender."""
    tecnico = _usuario(db, "tecnico@wisp.test", ("movil.averias",), perfil="tecnico")
    r = client_evidencias.get(
        f"/api/evidencias?cliente_id={cliente.id}", headers=cabecera_de(tecnico),
    )
    assert r.status_code == 200, r.text


def test_el_superadmin_no_queda_fuera(client_evidencias, db, cliente):
    rol = crear_rol(db, "jefe", "admin", es_superadmin=True)
    jefe = crear_usuario(db, "jefe@wisp.test", models.RolUsuario.admin, rol)
    r = client_evidencias.get(
        f"/api/evidencias?cliente_id={cliente.id}", headers=cabecera_de(jefe),
    )
    assert r.status_code == 200, r.text


# ── 3. El listado no vuelca el archivo entero ────────────────────────────────

def test_listar_sin_acotar_no_devuelve_toda_la_cartera(
    client_evidencias, oficina, evidencia,
):
    """Sin cliente_id, averia_id ni orden_retiro_id, la consulta antigua
    devolvia TODAS las evidencias de la base en una sola respuesta."""
    r = client_evidencias.get("/api/evidencias", headers=cabecera_de(oficina))
    assert r.status_code == 400, r.text


def test_acotar_por_averia_tambien_vale(client_evidencias, oficina, db, cliente):
    averia = models.Averia(
        cliente_id=cliente.id,
        motivo_reportado="Sin señal, no enciende el ONU",
        estado=models.EstadoAveria.pendiente,
    )
    db.add(averia)
    db.commit()
    db.refresh(averia)
    r = client_evidencias.get(
        f"/api/evidencias?averia_id={averia.id}", headers=cabecera_de(oficina),
    )
    assert r.status_code == 200, r.text


# ── 4. Cada descarga queda registrada ────────────────────────────────────────

def test_la_descarga_queda_en_la_bitacora(
    client_evidencias, oficina, evidencia, db,
):
    assert client_evidencias.get(
        f"/api/evidencias/{evidencia.id}/archivo", headers=cabecera_de(oficina),
    ).status_code == 200

    filas = db.query(models.BitacoraAcceso).all()
    assert len(filas) == 1, "la descarga tiene que quedar registrada"
    fila = filas[0]
    assert fila.usuario_id == oficina.id
    assert fila.accion == "evidencia.descarga"
    assert str(evidencia.id) in fila.objeto


def test_una_descarga_rechazada_no_ensucia_la_bitacora(
    client_evidencias, ajeno, evidencia, db,
):
    """Solo se registra lo que de verdad se llevo alguien."""
    assert client_evidencias.get(
        f"/api/evidencias/{evidencia.id}/archivo", headers=cabecera_de(ajeno),
    ).status_code == 403
    assert db.query(models.BitacoraAcceso).count() == 0


def test_dos_descargas_dejan_dos_lineas(client_evidencias, oficina, evidencia, db):
    cabecera = cabecera_de(oficina)
    for _ in range(2):
        client_evidencias.get(
            f"/api/evidencias/{evidencia.id}/archivo", headers=cabecera,
        )
    assert db.query(models.BitacoraAcceso).count() == 2
