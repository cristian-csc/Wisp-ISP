"""La API de la app del cliente esta apagada mientras no exista la app.

La app movil paso a ser solo del personal, pero la API que servia a la app
del cliente siguio montada: el router /api/cliente y los tres POST
/api/auth/cliente/*, que son los UNICOS tres endpoints sin sesion de las 198
rutas del sistema. Uno de ellos, solicitar-codigo, hace que el numero de
WhatsApp de la empresa le escriba a un cliente, asi que un desconocido podia
usar el sistema para mandar mensajes desde la linea de la empresa.

Se apaga con APP_CLIENTE_ACTIVA, por defecto en false, en vez de borrar el
codigo: el dia que vuelva la app es una linea en el .env. Mientras este
apagada la superficie no existe —404, no 403: un 403 confirmaria que el
endpoint esta ahi.

Lo que NO se apaga: el login del personal, que vive en el mismo router.
"""
import pytest

from app.config import settings

LOGIN = "/api/auth/cliente/login"
SOLICITAR = "/api/auth/cliente/solicitar-codigo"
VERIFICAR = "/api/auth/cliente/verificar-codigo"


@pytest.fixture(autouse=True)
def apagada(monkeypatch):
    """Vuelve a apagarla.

    conftest.py la enciende para toda la suite, porque las pruebas del login
    por codigo necesitan ese camino vivo. Esta fixture es autouse del modulo
    y corre despues de la de conftest, asi que aqui gana el apagado — que es
    lo que este fichero comprueba.
    """
    monkeypatch.setattr(settings, "APP_CLIENTE_ACTIVA", False)


@pytest.fixture
def client_apagada():
    """TestClient del router de auth con la app del cliente apagada."""
    from fastapi.testclient import TestClient

    from tests.conftest import make_auth_app

    with TestClient(make_auth_app()) as c:
        yield c


# -- Por defecto esta apagada ------------------------------------------------

def test_por_defecto_viene_apagada():
    """Lo que importa de este punto: no hay que acordarse de apagarla.

    Se mira el valor por defecto del campo y no una instancia de Settings,
    que leeria el .env de la maquina donde corran las pruebas.
    """
    from app.config import Settings
    assert Settings.model_fields["APP_CLIENTE_ACTIVA"].default is False


# -- Los tres POST sin sesion no existen -------------------------------------

@pytest.mark.parametrize("ruta", [LOGIN, SOLICITAR, VERIFICAR])
def test_los_endpoints_sin_sesion_no_existen_apagada(client_apagada, ruta):
    r = client_apagada.post(ruta, json={"usuario": "70111222", "password": "x"})
    assert r.status_code == 404, r.text


def test_solicitar_codigo_no_manda_whatsapp_apagada(client_apagada, bot, db):
    """El caso concreto: que nadie use la linea de la empresa para escribir."""
    from tests.conftest import crear_cliente, crear_plan, crear_zona

    crear_cliente(
        db, crear_zona(db), crear_plan(db), dni="70111222", telefono="951234567",
    )
    r = client_apagada.post(SOLICITAR, json={"usuario": "70111222"})
    assert r.status_code == 404, r.text
    assert bot.enviados == [], "no se puede enviar ningun mensaje con esto apagado"


# -- El personal no se queda fuera -------------------------------------------

def test_el_login_del_personal_sigue_funcionando_apagada(client_apagada, db):
    """Los dos logins comparten router: apagar uno no puede tocar el otro."""
    from passlib.context import CryptContext

    from app import models
    from tests.conftest import crear_rol, crear_usuario

    pwd = CryptContext(schemes=["bcrypt"], deprecated="auto")
    rol = crear_rol(db, "admin", "admin", es_superadmin=True)
    usuario = crear_usuario(db, "jefe@wisp.test", models.RolUsuario.admin, rol)
    usuario.hashed_password = pwd.hash("ClaveDelPersonal2026")
    db.commit()

    r = client_apagada.post("/api/auth/login", data={
        "username": "jefe@wisp.test", "password": "ClaveDelPersonal2026",
    })
    assert r.status_code == 200, r.text
    assert "access_token" in r.json()


# -- El router /api/cliente no se monta --------------------------------------

def _caminos(router):
    """Todas las rutas de una app, atravesando los routers envueltos.

    En fastapi nuevo include_router no aplana las rutas en app.routes: las
    envuelve, asi que hay que bajar. Es el mismo detalle que rompio la capa
    de permisos (ver test_ruta_de_permisos.py).
    """
    for r in getattr(router, "routes", []):
        camino = getattr(r, "path", None)
        if camino is not None:
            yield camino
        dentro = getattr(r, "app", None) or getattr(r, "router", None)
        if dentro is not None:
            yield from _caminos(dentro)


def test_el_router_del_cliente_no_se_monta_apagada():
    """Con la bandera apagada, main.py no monta /api/cliente en absoluto.

    main.py se importa una sola vez por sesion de pruebas y lo hace con el
    valor por defecto, que es apagado; por eso esta prueba mira el objeto app
    ya construido y no vuelve a importarlo.
    """
    from app.main import app

    assert settings.APP_CLIENTE_ACTIVA is False, (
        "esta prueba supone el valor por defecto; si alguien lo cambio, "
        "lo que hay que revisar es el .env de produccion"
    )
    del_cliente = [c for c in _caminos(app) if "/mis-pagos" in c or "/cambiar-pin" in c]
    assert del_cliente == [], (
        "el router de la app del cliente sigue montado: %s" % del_cliente
    )


def test_encendida_vuelve_a_funcionar(monkeypatch, db, bot):
    """Que el apagado sea reversible es la mitad de la decision.

    Se prueba sobre el camino que de verdad se quiere recuperar: pedir el
    codigo de acceso por WhatsApp.
    """
    from fastapi.testclient import TestClient

    from tests.conftest import crear_cliente, crear_plan, crear_zona, make_auth_app

    monkeypatch.setattr(settings, "APP_CLIENTE_ACTIVA", True)
    crear_cliente(
        db, crear_zona(db), crear_plan(db), dni="70111222", telefono="951234567",
    )
    with TestClient(make_auth_app()) as c:
        r = c.post(SOLICITAR, json={"usuario": "70111222"})
    assert r.status_code == 200, r.text
    assert bot.enviados, "encendida, el codigo tiene que salir por WhatsApp"
