"""Quien puede resolver un documento, cuantos al dia, y que queda escrito.

GET /api/consultas/documento devuelve el nombre de cualquier DNI peruano y la
razon social de cualquier RUC, y gasta la cuota contratada al proveedor.
Hasta el 2026-11-29 solo pedia get_current_user y no tenia regla en
acceso.py: cualquier cuenta del personal la tenia abierta, incluida una que
no da de alta clientes, y nada quedaba registrado salvo un contador mensual
agregado.

Lo que se fija aqui:
  1. entra exactamente quien puede dar de alta un cliente — la misma regla
     que POST /api/clientes, ni mas ni menos;
  2. cada consulta queda registrada: quien, que documento y cuando;
  3. hay un tope diario por empleado;
  4. el alta de clientes sigue funcionando igual, tope agotado incluido.
"""
from datetime import timedelta

import pytest

from app import acceso, bitacora, models
from app.config import settings
from .conftest import (
    cabecera_de, crear_cliente, crear_plan, crear_rol, crear_usuario, crear_zona,
)

RUTA = "/api/consultas/documento?tipo=dni&numero=12345678"


def _usuario(db, email, modulos, perfil="atencion_cliente"):
    rol = crear_rol(db, email.split("@")[0], perfil, modulos=modulos)
    return crear_usuario(db, email, models.RolUsuario(perfil), rol)


@pytest.fixture
def oficina(db):
    """Da de alta clientes desde el panel."""
    return _usuario(db, "oficina@wisp.test", ("panel.clientes_fibra",))


@pytest.fixture
def vendedor(db):
    """Da de alta clientes desde el movil."""
    return _usuario(db, "vendedor@wisp.test", ("movil.registrar",), perfil="vendedor_campo")


@pytest.fixture
def ajeno(db):
    """Personal real, pero de un modulo que no da de alta a nadie."""
    return _usuario(db, "gastos@wisp.test", ("panel.gastos",))


@pytest.fixture(autouse=True)
def sin_proveedor(monkeypatch):
    """Ninguna prueba sale a la red.

    Con el token vacio la consulta no llama al proveedor; lo que se mide es
    el permiso, el registro y el tope, que estan antes de esa llamada.
    """
    monkeypatch.setattr(settings, "APISPERU_TOKEN", "")


# -- 1. Entra quien da de alta clientes, y solo quien da de alta clientes -----

def test_el_personal_de_otro_modulo_no_consulta_documentos(client_consultas, ajeno):
    r = client_consultas.get(RUTA, headers=cabecera_de(ajeno))
    assert r.status_code == 403, r.text


def test_sin_sesion_no_se_consulta(client_consultas):
    assert client_consultas.get(RUTA).status_code == 401


def test_la_oficina_consulta_igual_que_antes(client_consultas, oficina):
    r = client_consultas.get(RUTA, headers=cabecera_de(oficina))
    assert r.status_code == 200, r.text
    assert "uso" in r.json()


def test_el_vendedor_de_campo_consulta_igual_que_antes(client_consultas, vendedor):
    """movil.registrar: el alta desde el movil necesita la consulta tanto
    como la del panel. Es el caso que el pedido dice NO romper."""
    r = client_consultas.get(RUTA, headers=cabecera_de(vendedor))
    assert r.status_code == 200, r.text


def test_la_regla_es_la_misma_que_la_del_alta_de_clientes():
    """No una lista de roles escrita a mano, que se desincroniza sola."""
    assert acceso.REGLAS[("GET", "/api/consultas/documento")] == (
        acceso.REGLAS[("POST", "/api/clientes")]
    )


def test_el_superadmin_no_queda_fuera(client_consultas, db):
    rol = crear_rol(db, "jefe", "admin", es_superadmin=True)
    jefe = crear_usuario(db, "jefe@wisp.test", models.RolUsuario.admin, rol)
    assert client_consultas.get(RUTA, headers=cabecera_de(jefe)).status_code == 200


# -- 2. Queda escrito quien consulto que documento ----------------------------

def test_la_consulta_queda_en_la_bitacora(client_consultas, oficina, db):
    assert client_consultas.get(RUTA, headers=cabecera_de(oficina)).status_code == 200

    filas = db.query(models.BitacoraAcceso).all()
    assert len(filas) == 1
    fila = filas[0]
    assert fila.usuario_id == oficina.id
    assert fila.accion == "consulta.documento"
    assert "12345678" in fila.objeto, "tiene que constar QUE documento se consulto"


def test_una_consulta_rechazada_no_queda_registrada(client_consultas, ajeno, db):
    client_consultas.get(RUTA, headers=cabecera_de(ajeno))
    assert db.query(models.BitacoraAcceso).count() == 0


def test_un_documento_mal_escrito_no_gasta_ni_queda_registrado(
    client_consultas, oficina, db,
):
    """No se resolvio nada, asi que no cuenta para el tope."""
    r = client_consultas.get(
        "/api/consultas/documento?tipo=dni&numero=123456789",
        headers=cabecera_de(oficina),
    )
    assert r.status_code == 200
    assert r.json()["origen"] == "formato"
    assert db.query(models.BitacoraAcceso).count() == 0


def test_tambien_queda_registrado_cuando_ya_era_cliente(
    client_consultas, oficina, db,
):
    """La rama 'ya es cliente' tambien devuelve el nombre de una persona."""
    crear_cliente(db, crear_zona(db), crear_plan(db), dni="12345678")
    r = client_consultas.get(RUTA, headers=cabecera_de(oficina))
    assert r.json()["origen"] == "sistema"
    assert db.query(models.BitacoraAcceso).count() == 1


# -- 3. El tope diario, por empleado ------------------------------------------

def test_al_pasar_el_tope_diario_se_corta(client_consultas, oficina, monkeypatch):
    monkeypatch.setattr(settings, "CONSULTAS_TOPE_DIARIO", 3)
    cabecera = cabecera_de(oficina)
    for i in range(3):
        r = client_consultas.get(
            "/api/consultas/documento?tipo=dni&numero=1234567%d" % i,
            headers=cabecera,
        )
        assert r.status_code == 200, "la consulta %d no deberia cortarse" % (i + 1)

    r = client_consultas.get(RUTA, headers=cabecera)
    assert r.status_code == 429, r.text


def test_el_tope_es_de_cada_empleado_no_de_la_empresa(
    client_consultas, oficina, db, monkeypatch,
):
    monkeypatch.setattr(settings, "CONSULTAS_TOPE_DIARIO", 2)
    cabecera = cabecera_de(oficina)
    for i in range(2):
        client_consultas.get(
            "/api/consultas/documento?tipo=dni&numero=1234567%d" % i, headers=cabecera,
        )
    assert client_consultas.get(RUTA, headers=cabecera).status_code == 429

    otra = _usuario(db, "otra@wisp.test", ("panel.clientes_fibra",))
    assert client_consultas.get(
        RUTA, headers=cabecera_de(otra),
    ).status_code == 200, "el tope de una cuenta no puede frenar a la de al lado"


def test_una_consulta_cortada_por_el_tope_no_se_registra_otra_vez(
    client_consultas, oficina, db, monkeypatch,
):
    monkeypatch.setattr(settings, "CONSULTAS_TOPE_DIARIO", 1)
    cabecera = cabecera_de(oficina)
    client_consultas.get(RUTA, headers=cabecera)
    client_consultas.get(RUTA, headers=cabecera)
    client_consultas.get(RUTA, headers=cabecera)
    assert db.query(models.BitacoraAcceso).count() == 1


def test_lo_de_ayer_no_cuenta_para_el_tope_de_hoy(
    client_consultas, oficina, db, monkeypatch,
):
    monkeypatch.setattr(settings, "CONSULTAS_TOPE_DIARIO", 2)
    ayer = bitacora.hoy_en_lima() - timedelta(days=1)
    for i in range(5):
        db.add(models.BitacoraAcceso(
            usuario_id=oficina.id, accion="consulta.documento",
            objeto="dni:1111111%d" % i, dia=ayer,
        ))
    db.commit()

    assert client_consultas.get(
        RUTA, headers=cabecera_de(oficina),
    ).status_code == 200, "el tope es diario, no acumulado"


# -- 4. El alta de clientes no se rompe ---------------------------------------

def test_el_tope_no_bloquea_el_alta_de_clientes(
    client_consultas, client_clientes, oficina, db, monkeypatch,
):
    """La regla del modulo: nada de esto puede impedir registrar un cliente.

    Agotado el tope, el formulario deja escribir el nombre a mano — el
    frontend ya cae a ese camino ante cualquier error de la consulta — y el
    alta sigue entrando.
    """
    monkeypatch.setattr(settings, "CONSULTAS_TOPE_DIARIO", 1)
    cabecera = cabecera_de(oficina)
    client_consultas.get(RUTA, headers=cabecera)
    assert client_consultas.get(RUTA, headers=cabecera).status_code == 429

    zona, plan = crear_zona(db), crear_plan(db)
    r = client_clientes.post("/api/clientes", json={
        "nombre": "Cliente Escrito A Mano",
        "dni": "87654321",
        "telefono": "951000111",
        "direccion": "Av. Siempre Viva 123",
        "zona_id": zona.id,
        "plan_id": plan.id,
        "tipo_conexion": "inalambrico",
        "fecha_instalacion": "2026-11-29",
    })
    assert r.status_code == 201, "el alta tiene que seguir funcionando: %s" % r.text
