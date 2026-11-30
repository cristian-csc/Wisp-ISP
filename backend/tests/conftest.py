"""
Configuración compartida para todos los tests.

Corre contra PostgreSQL, no contra SQLite. El motivo está escrito en
tests/basedatos.py: con SQLite la suite en verde dejaba de significar lo que
parecía — tipos distintos, columnas con zona que vuelven sin zona,
restricciones que no existen y `with_for_update()` que no bloquea nada.

Hace falta PostgreSQL levantado:  docker compose up -d postgres
"""
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy.orm import sessionmaker
from datetime import date

from app.database import Base, get_db
from tests import basedatos
from app.routers.auth import get_current_user
from app.routers import auth as auth_router
from app.routers import pagos as pagos_router
from app.routers import gastos as gastos_router
from app.routers import whatsapp as whatsapp_router
from app.routers import clientes as clientes_router
from app.routers import cliente_app as cliente_app_router
from app.routers import evidencias as evidencias_router
from app.routers import consultas as consultas_router
from app.routers import unidades as unidades_router
from app.routers import combustible as combustible_router
from app.routers import jornadas as jornadas_router
from app import acceso, mensajeria, models
from app.config import settings

# ── La base de datos de las pruebas ──────────────────────────────────────────
# El motor se monta una sola vez al cargar conftest: crear la base y el
# esquema 270 veces en PostgreSQL tarda minutos. Entre pruebas se vacían las
# tablas (ver reset_db más abajo).

engine_test = basedatos.preparar_motor()
TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine_test)


def override_get_db():
    db = TestingSessionLocal()
    try:
        yield db
    finally:
        db.close()


# Usuario falso — evita autenticación real en todos los endpoints
#
# `rol` tiene que ser el miembro del enum y NO la cadena "admin". Este objeto
# nunca pasa por un flush de SQLAlchemy, así que el atributo se queda tal como
# se escribe aquí: con una cadena, `usuario.rol.value` revienta con
#   AttributeError: 'str' object has no attribute 'value'
# Antes daba igual, porque nadie leía `.value`. Cuando se añadió el sistema de
# roles y módulos, require_roles() empezó a llamar a rol_de_la_cuenta(), que sí
# lo lee (auth.py), y las 30 pruebas de la suite pasaron a fallar de golpe —
# todas por esta línea, no por 30 problemas distintos.
MOCK_USER = models.Usuario(
    id=99,
    nombre="Test Admin",
    email="test@wisp.test",
    hashed_password="x",
    rol=models.RolUsuario.admin,
    activo=True,
)


def override_get_current_user():
    return MOCK_USER


# ── App minimalista solo con los routers que se testean ──────────────────────
# (evita el lifespan de main.py que intentaría conectarse a PostgreSQL)

def make_test_app() -> FastAPI:
    app = FastAPI()
    app.include_router(pagos_router.router, prefix="/pagos")
    app.include_router(gastos_router.router, prefix="/gastos")
    app.dependency_overrides[get_db] = override_get_db
    app.dependency_overrides[get_current_user] = override_get_current_user
    return app


def make_clientes_app() -> FastAPI:
    """App con el router de clientes y la sesion simulada.

    Aqui si se sustituye get_current_user: lo que se mide no es el permiso,
    sino QUE datos salen en la respuesta.
    """
    app = FastAPI()
    app.include_router(clientes_router.router, prefix="/api/clientes")
    acceso.registrar_rutas(clientes_router.router, "/api/clientes")
    app.dependency_overrides[get_db] = override_get_db
    app.dependency_overrides[get_current_user] = override_get_current_user
    return app


def make_cliente_app_app() -> FastAPI:
    """App con los endpoints de la app movil del cliente.

    No se sustituye get_current_cliente: lo que se prueba es quien conserva la
    sesion y quien la pierde.
    """
    app = FastAPI()
    app.include_router(cliente_app_router.router, prefix="/api/cliente")
    acceso.registrar_rutas(cliente_app_router.router, "/api/cliente")
    app.dependency_overrides[get_db] = override_get_db
    return app


def make_evidencias_app() -> FastAPI:
    """App del archivo de fotos, con los permisos REALES.

    Aqui NO se sustituye get_current_user: lo que se mide es quien puede
    listar y descargar las fotos de los clientes (DNI, fachadas, recibos),
    asi que simular la sesion vaciaria la prueba. El prefijo es el de
    produccion porque acceso.py indexa por (metodo, ruta).
    """
    app = FastAPI()
    app.include_router(evidencias_router.router, prefix="/api/evidencias")
    acceso.registrar_rutas(evidencias_router.router, "/api/evidencias")
    app.dependency_overrides[get_db] = override_get_db
    return app


def make_consultas_app() -> FastAPI:
    """App de la consulta de documento, con los permisos REALES.

    La consulta resuelve el nombre de cualquier DNI peruano y gasta la cuota
    contratada, asi que lo que se mide es quien puede llamarla. No se
    sustituye get_current_user.
    """
    app = FastAPI()
    app.include_router(consultas_router.router, prefix="/api/consultas")
    acceso.registrar_rutas(consultas_router.router, "/api/consultas")
    app.dependency_overrides[get_db] = override_get_db
    return app


def make_flota_app() -> FastAPI:
    """App de flota y combustible, con los permisos REALES.

    Los dos routers juntos porque comparten puerta: la lista de unidades se
    usa para registrar una carga.
    """
    app = FastAPI()
    app.include_router(unidades_router.router, prefix="/api/unidades")
    acceso.registrar_rutas(unidades_router.router, "/api/unidades")
    app.include_router(combustible_router.router, prefix="/api/combustible")
    acceso.registrar_rutas(combustible_router.router, "/api/combustible")
    app.dependency_overrides[get_db] = override_get_db
    return app


def make_jornadas_app() -> FastAPI:
    """App de jornadas, con los permisos REALES.

    Se usa para los puntos de GPS: lo que se mide es que el servidor no se
    crea lo que le manda el movil.
    """
    app = FastAPI()
    app.include_router(jornadas_router.router, prefix="/api/jornadas")
    acceso.registrar_rutas(jornadas_router.router, "/api/jornadas")
    app.dependency_overrides[get_db] = override_get_db
    return app


def make_permisos_app() -> FastAPI:
    """App para probar quien puede llamar a que endpoint.

    Como en make_auth_app(), aqui NO se sustituye get_current_user: lo que se
    mide es justamente el permiso, asi que simular la sesion vaciaria la
    prueba. El prefijo es el de produccion porque acceso.py indexa las reglas
    por (metodo, ruta) y con otro prefijo no encontraria ninguna.
    """
    app = FastAPI()
    app.include_router(whatsapp_router.router, prefix="/api/whatsapp")
    # Igual que montar() en main.py. Sin esto, acceso.py no sabria que
    # /api/whatsapp/qr es esa ruta y la regla de modulo no se aplicaria: la
    # prueba de permisos pasaria por el motivo equivocado.
    acceso.registrar_rutas(whatsapp_router.router, "/api/whatsapp")
    app.dependency_overrides[get_db] = override_get_db
    return app


def make_auth_app() -> FastAPI:
    """App para probar la autenticación de verdad.

    Aquí NO se sustituye get_current_user: lo que se prueba es justamente
    quién entra y quién no, así que simular la sesión haría la prueba inútil.
    El prefijo es el de producción para que las rutas sean las mismas.
    """
    app = FastAPI()
    app.include_router(auth_router.router, prefix="/api/auth")
    acceso.registrar_rutas(auth_router.router, "/api/auth")
    app.dependency_overrides[get_db] = override_get_db
    return app


# ── Fixtures ──────────────────────────────────────────────────────────────────

def _sembrar_mock_user() -> None:
    """Mete MOCK_USER en la tabla `usuarios` de verdad.

    Hasta el 2026-11-30 MOCK_USER era solo un objeto en memoria con id=99 y
    nunca existio como fila. Con SQLite eso no daba problema porque SQLite no
    exige las claves ajenas si no se le activan a mano (PRAGMA
    foreign_keys=ON), asi que todo lo que las pruebas escribian a nombre del
    usuario de la sesion —historial de pagos, gastos, unidades, jornadas—
    apuntaba a un usuario inexistente y pasaba igual.

    En PostgreSQL las claves ajenas son de verdad: 51 pruebas se cayeron con
    ForeignKeyViolation en cuanto la suite se mudo. No eran 51 problemas
    nuevos, era esta linea que faltaba, y mientras falto esas 51 pruebas
    comprobaban su asunto contra una restriccion que no se estaba aplicando.

    TRUNCATE ... RESTART IDENTITY deja la secuencia de ids en 1, y meter el 99
    a mano no la mueve, asi que los usuarios que creen las pruebas siguen
    saliendo 1, 2, 3... sin chocar.
    """
    sesion = TestingSessionLocal()
    try:
        sesion.add(models.Usuario(
            id=MOCK_USER.id,
            nombre=MOCK_USER.nombre,
            email=MOCK_USER.email,
            hashed_password=MOCK_USER.hashed_password,
            rol=MOCK_USER.rol,
            activo=True,
        ))
        sesion.commit()
    finally:
        sesion.close()


@pytest.fixture(autouse=True)
def reset_db():
    """Deja la base vacía antes de cada prueba.

    Antes esto era create_all() + drop_all() en cada prueba, que con SQLite
    en memoria costaba nada. En PostgreSQL son 45 tablas con sus índices y
    restricciones: hacerlo 270 veces tarda minutos. TRUNCATE deja el mismo
    estado —tablas vacías y contadores de id en 1— en milisegundos.

    Va antes de la prueba y no después, para que una prueba que falle deje la
    base como estaba para mirarla.
    """
    basedatos.vaciar(engine_test)
    _sembrar_mock_user()
    yield


@pytest.fixture
def db():
    """Sesión de BD directa para preparar datos de prueba."""
    session = TestingSessionLocal()
    try:
        yield session
    finally:
        session.close()


@pytest.fixture
def client():
    """TestClient de FastAPI con BD en memoria y auth desactivada."""
    app = make_test_app()
    with TestClient(app) as c:
        yield c


@pytest.fixture
def client_auth():
    """TestClient con la autenticación REAL, para probar quién entra."""
    app = make_auth_app()
    with TestClient(app) as c:
        yield c


@pytest.fixture
def client_clientes():
    """TestClient del router de clientes, con la sesion simulada."""
    app = make_clientes_app()
    with TestClient(app) as c:
        yield c


@pytest.fixture
def client_cliente_app():
    """TestClient de la app movil del cliente, con la sesion REAL."""
    app = make_cliente_app_app()
    with TestClient(app) as c:
        yield c


@pytest.fixture
def client_evidencias():
    """TestClient del archivo de fotos, con los permisos REALES."""
    app = make_evidencias_app()
    with TestClient(app) as c:
        yield c


@pytest.fixture
def client_consultas():
    """TestClient de la consulta de documento, con los permisos REALES."""
    app = make_consultas_app()
    with TestClient(app) as c:
        yield c


@pytest.fixture
def client_flota():
    """TestClient de flota y combustible, con los permisos REALES."""
    app = make_flota_app()
    with TestClient(app) as c:
        yield c


@pytest.fixture
def client_jornadas():
    """TestClient de jornadas, con los permisos REALES."""
    app = make_jornadas_app()
    with TestClient(app) as c:
        yield c


@pytest.fixture
def client_permisos():
    """TestClient con los permisos REALES, para probar quien entra."""
    app = make_permisos_app()
    with TestClient(app) as c:
        yield c


@pytest.fixture(autouse=True)
def app_cliente_encendida(monkeypatch):
    """Enciende la API de la app del cliente para la suite.

    Desde el 2026-11-29 APP_CLIENTE_ACTIVA viene apagada: la app movil del
    cliente se retiro y su API no se monta mientras no vuelva. Pero las
    pruebas del login por codigo de WhatsApp —que son las que demuestran que
    el DNI ya no es una contrasena— tienen que seguir ejercitando ese camino,
    porque el codigo sigue ahi y el dia que se encienda tiene que funcionar.

    Es autouse para no tener que acordarse en cada prueba. El que comprueba
    el apagado (tests/test_app_cliente_apagada.py) la vuelve a apagar con su
    propia fixture autouse, que corre despues de esta.
    """
    monkeypatch.setattr(settings, "APP_CLIENTE_ACTIVA", True)


@pytest.fixture(autouse=True)
def reset_freno():
    """Vacía el freno de fuerza bruta entre pruebas.

    Sin esto, una prueba que agota los intentos deja bloqueada a la siguiente
    y el fallo aparece en un sitio que no tiene nada que ver. Es autouse
    porque el día que alguien añada una prueba de login y no se acuerde de
    pedir la fixture, el error sería dificilísimo de entender.

    Desde el 2026-11-26 el freno vive en la tabla freno_login y no en dos
    diccionarios de módulo (hallazgo B-6), así que lo que hay que vaciar es la
    tabla. reset_db ya recrea el esquema entre pruebas; esto cubre además el
    caso de varias peticiones dentro de una misma prueba.
    """
    yield
    sesion = TestingSessionLocal()
    try:
        sesion.query(models.FrenoLogin).delete()
        sesion.commit()
    except Exception:
        # La tabla puede no existir todavía si la prueba fallo al montar el
        # esquema; no es trabajo de esta fixture quejarse de eso.
        sesion.rollback()
    finally:
        sesion.close()


class BotFalso:
    """Sustituye al bot de WhatsApp y se queda con lo que se le manda.

    Hace dos cosas a la vez: evita que las pruebas llamen por red a un bot
    que no existe, y deja leer el código que se envió — que es la única forma
    de probar el canje sin saltarse el camino real.
    """

    def __init__(self):
        self.enviados: list[tuple[str, str]] = []
        self.responder_ok = True

    def enviar_texto(self, phone, mensaje, timeout=15):
        self.enviados.append((phone, mensaje))
        return (True, "enviado") if self.responder_ok else (False, "bot caído")

    @property
    def ultimo_codigo(self) -> str:
        """Los 6 dígitos del último mensaje enviado."""
        import re
        assert self.enviados, "no se envió ningún mensaje"
        hallados = re.findall(r"\b(\d{6})\b", self.enviados[-1][1])
        assert hallados, f"no hay un código de 6 dígitos en: {self.enviados[-1][1]!r}"
        return hallados[-1]


@pytest.fixture
def bot(monkeypatch) -> BotFalso:
    falso = BotFalso()
    # Se parchea donde se USA (app.routers.auth lo llama como
    # mensajeria.enviar_texto), no donde se define.
    monkeypatch.setattr(mensajeria, "enviar_texto", falso.enviar_texto)
    return falso


# ── Helpers de seed ───────────────────────────────────────────────────────────

def crear_zona(db) -> models.Zona:
    zona = models.Zona(
        nombre="Zona Test",
        ip_wireguard="10.10.0.99",
        activo=True,
    )
    db.add(zona)
    db.commit()
    db.refresh(zona)
    return zona


def crear_plan(db) -> models.Plan:
    plan = models.Plan(
        codigo="PLAN-T",
        nombre="Plan Test",
        bajada_mbps=20,
        subida_mbps=5,
        precio=50.0,
        activo=True,
    )
    db.add(plan)
    db.commit()
    db.refresh(plan)
    return plan


def crear_cliente(
    db,
    zona: models.Zona,
    plan: models.Plan,
    estado: str = "activo",
    fecha_instalacion: date = date(2026, 1, 15),
    fecha_vencimiento: date | None = date(2026, 7, 15),
    # Los cuatro de abajo son para las pruebas de autenticación del cliente.
    # Por defecto van vacíos, que es como estaba antes de añadirlos: así las
    # pruebas de pagos y gastos no cambian de comportamiento.
    dni: str | None = None,
    telefono: str | None = None,
    pin_app: str | None = None,
    usuario_pppoe: str = "test_user",
    linea: int = 1,
) -> models.Cliente:
    cliente = models.Cliente(
        nombre="Cliente Test",
        dni=dni,
        telefono=telefono,
        usuario_pppoe=usuario_pppoe,
        password_pppoe="test_pass",
        pin_app=pin_app,
        linea=linea,
        zona_id=zona.id,
        plan_id=plan.id,
        fecha_instalacion=fecha_instalacion,
        fecha_vencimiento=fecha_vencimiento,
        estado=models.EstadoCliente(estado),
        tipo_conexion=models.TipoConexion.inalambrico,
        estado_equipo=models.EstadoEquipo.sin_equipo,
    )
    db.add(cliente)
    db.commit()
    db.refresh(cliente)
    return cliente


# ── Helpers de seed: roles, modulos y usuarios del personal ───────────────────
# Sin filas en `roles`, rol_de_la_cuenta() devuelve None y require_roles() cae
# al camino antiguo (solo el tipo de cuenta), que es justo el que NO se quiere
# probar: la capa de modulos se saltaria sin que la prueba lo note.

def crear_rol(
    db,
    clave: str,
    perfil_base: str,
    es_superadmin: bool = False,
    modulos: tuple = (),
) -> models.Rol:
    rol = models.Rol(
        clave=clave,
        nombre=clave.title(),
        es_superadmin=es_superadmin,
        es_sistema=True,
        perfil_base=perfil_base,
    )
    db.add(rol)
    db.commit()
    db.refresh(rol)

    if modulos:
        padre = db.query(models.ModuloPadre).filter(
            models.ModuloPadre.nombre == "Pruebas",
            models.ModuloPadre.plataforma == "panel",
        ).first()
        if padre is None:
            padre = models.ModuloPadre(nombre="Pruebas", plataforma="panel")
            db.add(padre)
            db.commit()
            db.refresh(padre)

        for clave_modulo in modulos:
            modulo = db.query(models.Modulo).filter(
                models.Modulo.clave == clave_modulo
            ).first()
            if modulo is None:
                modulo = models.Modulo(
                    clave=clave_modulo,
                    nombre=clave_modulo,
                    modulo_padre_id=padre.id,
                    plataforma="panel",
                    activo=True,
                )
                db.add(modulo)
                db.commit()
                db.refresh(modulo)
            db.add(models.RolModulo(rol_id=rol.id, modulo_id=modulo.id))
        db.commit()

    return rol


def crear_usuario(db, email: str, rol: models.RolUsuario, rol_fila=None) -> models.Usuario:
    usuario = models.Usuario(
        nombre=email.split("@")[0],
        email=email,
        hashed_password="x",
        rol=rol,
        rol_id=rol_fila.id if rol_fila is not None else None,
        activo=True,
    )
    db.add(usuario)
    db.commit()
    db.refresh(usuario)
    return usuario


def cabecera_de(usuario: models.Usuario) -> dict:
    """La cabecera Authorization de una sesion real de ese usuario."""
    token = auth_router.create_access_token({"sub": usuario.email})
    return {"Authorization": f"Bearer {token}"}
