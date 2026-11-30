"""Flota y combustible dentro del modelo de permisos.

/api/unidades y /api/combustible entraron esta semana y se quedaron fuera de
acceso.py: definian sus guardas en el propio router con require_roles() y
ninguno de sus endpoints tenia regla de modulo. El modelo de dos capas
funciona, pero solo protege a quien se apunta a el, asi que estos dos
routers dependian solo del tipo de cuenta.

Lo que cambia: require_roles() se queda —es la capa 1 en todo el proyecto, y
quitarla seria abrir, no cerrar— y ahora cada endpoint tiene ademas su regla
de modulo. Las fotos del surtidor y de la boleta son comprobantes de gasto,
y la lista de unidades son las placas de la empresa.

Lo que NO cambia: quien podia hacer cada cosa antes la sigue pudiendo. Los
modulos que se exigen son los que esas cuentas ya tienen.
"""
import pytest

from app import acceso, models
from .conftest import cabecera_de, crear_rol, crear_usuario


def _usuario(db, email, modulos, perfil="atencion_cliente"):
    rol = crear_rol(db, email.split("@")[0], perfil, modulos=modulos)
    return crear_usuario(db, email, models.RolUsuario(perfil), rol)


@pytest.fixture
def unidad(db):
    u = models.Unidad(placa="V1A-234", marca="Honda", modelo="XR150", activo=True)
    db.add(u)
    db.commit()
    db.refresh(u)
    return u


@pytest.fixture
def gerencia(db):
    return _usuario(
        db, "gerencia@wisp.test", ("panel.unidades", "panel.combustible"), perfil="admin",
    )


@pytest.fixture
def tecnico(db):
    """Un tecnico con sus modulos de campo de siempre, ninguno nuevo."""
    return _usuario(db, "tecnico@wisp.test", ("movil.ordenes",), perfil="tecnico")


@pytest.fixture
def ajeno(db):
    """Personal real, de un modulo que no tiene nada que ver con la flota."""
    return _usuario(db, "gastos@wisp.test", ("panel.gastos",))


# Los dos sujetos que de verdad miden la capa de modulos: su TIPO de cuenta si
# esta permitido en require_roles(), asi que antes de este commit entraban. Lo
# que los deja fuera ahora es no tener ningun modulo de flota.

@pytest.fixture
def tecnico_sin_modulo_de_flota(db):
    """Tipo tecnico —permitido por require_roles— con un modulo ajeno."""
    return _usuario(db, "tecnico_gastos@wisp.test", ("panel.gastos",), perfil="tecnico")


@pytest.fixture
def gerente_sin_modulo_de_combustible(db):
    """Tipo admin pero NO superadmin, y sin panel.combustible.

    El rol `admin` de verdad es superadmin y se salta las reglas de modulo
    (acceso.permite_con_roles), asi que no sirve para medir nada. Este es un
    rol de tipo admin creado a mano, como los que el administrador puede
    crear en el panel.
    """
    rol = crear_rol(db, "gerente_limitado", "admin", modulos=("panel.gastos",))
    return crear_usuario(db, "gerente@wisp.test", models.RolUsuario.admin, rol)


# -- La lista de unidades ----------------------------------------------------

def test_el_de_caja_no_ve_la_flota(client_flota, ajeno):
    """Regresion de la capa 1: atencion_cliente nunca estuvo en la lista."""
    r = client_flota.get("/api/unidades", headers=cabecera_de(ajeno))
    assert r.status_code == 403, r.text


def test_un_tecnico_sin_modulo_de_flota_no_ve_las_placas(
    client_flota, tecnico_sin_modulo_de_flota, unidad,
):
    """La prueba de la capa 2.

    Es tecnico, asi que require_roles() lo deja pasar: hasta este commit veia
    la lista completa de placas de la empresa sin tener ningun modulo que
    tenga que ver con la flota.
    """
    r = client_flota.get(
        "/api/unidades", headers=cabecera_de(tecnico_sin_modulo_de_flota),
    )
    assert r.status_code == 403, r.text


def test_gerencia_ve_la_flota(client_flota, gerencia, unidad):
    r = client_flota.get("/api/unidades", headers=cabecera_de(gerencia))
    assert r.status_code == 200, r.text
    assert [u["placa"] for u in r.json()] == ["V1A-234"]


def test_el_tecnico_sigue_viendo_la_lista_para_elegir_unidad(
    client_flota, tecnico, unidad,
):
    """El caso que no se puede romper: en campo hay que elegir la unidad."""
    r = client_flota.get("/api/unidades", headers=cabecera_de(tecnico))
    assert r.status_code == 200, r.text


def test_la_vendedora_de_campo_sigue_viendo_la_lista(client_flota, db, unidad):
    vendedora = _usuario(
        db, "vendedora@wisp.test", ("movil.jornada",), perfil="vendedor_campo",
    )
    assert client_flota.get(
        "/api/unidades", headers=cabecera_de(vendedora),
    ).status_code == 200


def test_sin_sesion_no_se_ve_la_flota(client_flota):
    assert client_flota.get("/api/unidades").status_code == 401


# -- El CRUD de unidades ----------------------------------------------------

def test_el_tecnico_no_da_de_alta_unidades(client_flota, tecnico):
    r = client_flota.post("/api/unidades", json={"placa": "XYZ-999"},
                          headers=cabecera_de(tecnico))
    assert r.status_code == 403, r.text


def test_gerencia_da_de_alta_una_unidad(client_flota, gerencia):
    r = client_flota.post(
        "/api/unidades",
        json={"placa": "XYZ-999", "marca": "Yamaha", "modelo": "YBR", "activo": True},
        headers=cabecera_de(gerencia),
    )
    assert r.status_code == 201, r.text


def test_la_flota_se_puede_delegar_sin_ser_administrador(client_flota, db):
    """panel.unidades es delegable, como Gastos o Planes.

    Es un cambio deliberado: antes el CRUD era de la cuenta de administrador
    y punto. Hoy nadie mas tiene el modulo —la migracion que lo creo se lo
    dio solo a admin—, asi que al desplegar no cambia nada; concederlo pasa a
    ser una decision explicita del administrador, como el resto del menu.
    """
    encargado = _usuario(db, "encargado@wisp.test", ("panel.unidades",))
    r = client_flota.post(
        "/api/unidades",
        json={"placa": "ABC-111", "marca": "Honda", "modelo": "CG", "activo": True},
        headers=cabecera_de(encargado),
    )
    assert r.status_code == 201, r.text


def test_el_de_gastos_no_borra_unidades(client_flota, ajeno, unidad):
    assert client_flota.delete(
        "/api/unidades/%d" % unidad.id, headers=cabecera_de(ajeno),
    ).status_code == 403


# -- Combustible: el gasto y sus comprobantes --------------------------------

def test_el_de_caja_no_ve_el_gasto_de_combustible(client_flota, ajeno):
    """Regresion de la capa 1."""
    r = client_flota.get("/api/combustible", headers=cabecera_de(ajeno))
    assert r.status_code == 403, r.text


def test_un_rol_de_gerencia_sin_el_modulo_no_ve_el_gasto(
    client_flota, gerente_sin_modulo_de_combustible,
):
    """La prueba de la capa 2 en combustible.

    Tipo de cuenta admin, asi que require_roles() lo deja pasar; lo que lo
    deja fuera es no tener panel.combustible. El administrador de verdad es
    superadmin y no se ve afectado.
    """
    r = client_flota.get(
        "/api/combustible", headers=cabecera_de(gerente_sin_modulo_de_combustible),
    )
    assert r.status_code == 403, r.text


def test_el_tecnico_no_ve_el_detalle_de_combustible(client_flota, tecnico):
    """El tecnico registra cargas; el gasto de la empresa es de gerencia."""
    assert client_flota.get(
        "/api/combustible", headers=cabecera_de(tecnico),
    ).status_code == 403


def test_gerencia_ve_el_detalle_de_combustible(client_flota, gerencia):
    r = client_flota.get("/api/combustible", headers=cabecera_de(gerencia))
    assert r.status_code == 200, r.text


def test_el_de_gastos_no_ve_la_foto_del_surtidor(client_flota, ajeno):
    """Las fotos son comprobantes de un gasto: misma puerta que el detalle."""
    assert client_flota.get(
        "/api/combustible/1/foto-surtidor", headers=cabecera_de(ajeno),
    ).status_code == 403


def test_un_tecnico_sin_modulo_de_flota_no_registra_cargas(
    client_flota, tecnico_sin_modulo_de_flota,
):
    """Una carga es un gasto de la empresa: antes bastaba con ser tecnico."""
    r = client_flota.post(
        "/api/combustible", data={"unidad_id": "1", "monto": "50"},
        headers=cabecera_de(tecnico_sin_modulo_de_flota),
    )
    assert r.status_code == 403, r.text


def test_el_tecnico_sigue_pudiendo_registrar_una_carga(client_flota, tecnico):
    """Se mide el permiso, no el formulario: sin las fotos esto contesta 422,
    y lo que importa es que NO sea 403."""
    r = client_flota.post("/api/combustible", data={"unidad_id": "1", "monto": "50"},
                          headers=cabecera_de(tecnico))
    assert r.status_code != 403, r.text


def test_la_vendedora_de_campo_no_registra_cargas(client_flota, db):
    """Se conserva tal cual: las vendedoras no cargan combustible."""
    vendedora = _usuario(
        db, "vendedora2@wisp.test", ("movil.jornada",), perfil="vendedor_campo",
    )
    r = client_flota.post("/api/combustible", data={"unidad_id": "1", "monto": "50"},
                          headers=cabecera_de(vendedora))
    assert r.status_code == 403, r.text


# -- La comprobacion que impide que el proximo router entre sin reglas -------

def test_ningun_endpoint_de_flota_se_queda_sin_regla():
    """Esta es la prueba util a largo plazo.

    El hallazgo no fue un permiso mal puesto: fue que dos routers nuevos
    entraron sin pasar por acceso.py y nadie lo noto, porque un endpoint sin
    regla no da ningun error — simplemente queda como lo diga require_roles().
    """
    import app.main  # noqa: F401  -- montar() llena el registro

    con_regla = set(acceso.REGLAS) | set(acceso.LECTURAS)
    sin_regla = sorted(
        (metodo, ruta) for metodo, ruta in acceso._RUTAS_CONOCIDAS
        if (ruta.startswith("/api/unidades") or ruta.startswith("/api/combustible"))
        and (metodo, ruta) not in con_regla
    )
    assert not sin_regla, (
        "estos endpoints de flota no tienen regla de modulo, asi que dependen "
        "solo del tipo de cuenta: %s" % sin_regla
    )
