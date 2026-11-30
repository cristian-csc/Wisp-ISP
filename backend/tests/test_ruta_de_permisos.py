"""De donde saca la capa de permisos la ruta que esta decidiendo.

`acceso.py` indexa sus reglas por `(metodo, ruta)`, con rutas completas como
`/api/whatsapp/qr`. Hasta el 2026-11-26 esa ruta se leia asi:

    getattr(request.scope.get("route"), "path", "")

`route` es un objeto interno de Starlette y `path` no es parte de su contrato
publico. Al preparar la subida de fastapi que cierra A-4 resulto que en las
versiones nuevas ese atributo pasa a valer `/qr` en vez de
`/api/whatsapp/qr`, porque include_router ya no aplana las rutas en
`app.routes`: las envuelve en un `_IncludedRouter`.

La consecuencia no habria sido un error visible, y eso es lo peor: ninguna
clave de REGLAS ni de LECTURAS vuelve a coincidir, `permite_lectura()`
devuelve True porque no encuentra regla, y la capa de modulos deja de
aplicarse entera. Cualquier cuenta del personal podria leer la lista completa
de clientes.

Estas pruebas fijan que la resolucion funciona con las dos formas del
atributo, para que la subida de version sea un cambio de version y no una
loteria.
"""
import re

import pytest
from fastapi import APIRouter, FastAPI, Request
from fastapi.testclient import TestClient

from app import acceso


@pytest.fixture
def app_montada():
    """Una app con dos routers, montada como lo hace main.py."""
    r1 = APIRouter()

    @r1.get("/qr")
    def qr(request: Request):
        return {"ruta": acceso.ruta_de(request)}

    r2 = APIRouter()

    @r2.get("/{cliente_id}/historial")
    def historial(cliente_id: int, request: Request):
        return {"ruta": acceso.ruta_de(request)}

    app = FastAPI()
    app.include_router(r1, prefix="/api/whatsapp")
    acceso.registrar_rutas(r1, "/api/whatsapp")
    app.include_router(r2, prefix="/api/clientes")
    acceso.registrar_rutas(r2, "/api/clientes")
    return app


def test_devuelve_la_ruta_completa(app_montada):
    c = TestClient(app_montada)
    assert c.get("/api/whatsapp/qr").json()["ruta"] == "/api/whatsapp/qr"


def test_conserva_la_plantilla_del_parametro(app_montada):
    """La clave de REGLAS es la plantilla, no la ruta con el 7 dentro."""
    c = TestClient(app_montada)
    assert c.get("/api/clientes/7/historial").json()["ruta"] == (
        "/api/clientes/{cliente_id}/historial"
    )


def test_funciona_con_el_path_relativo_de_fastapi_nuevo(app_montada):
    """La prueba del hallazgo.

    Se simula la version nueva poniendo `path` relativo, que es como queda
    cuando include_router envuelve las rutas en vez de aplanarlas. La ruta
    completa debe seguir saliendo.
    """
    for ruta in app_montada.routes:
        if getattr(ruta, "path", "") == "/api/whatsapp/qr":
            ruta.path = "/qr"
            break
    else:
        pytest.skip("esta version de fastapi ya no aplana las rutas")

    c = TestClient(app_montada)
    assert c.get("/api/whatsapp/qr").json()["ruta"] == "/api/whatsapp/qr", (
        "la ruta se seguia deduciendo de route.path"
    )


def test_una_ruta_fuera_de_todo_prefijo_no_se_confunde_con_otra():
    """Mejor no encontrar regla que encontrar la equivocada."""
    app = FastAPI()

    @app.get("/suelta")
    def suelta(request: Request):
        return {"ruta": acceso.ruta_de(request)}

    assert TestClient(app).get("/suelta").json()["ruta"] == ""


def test_las_reglas_apuntan_a_rutas_que_existen():
    """Ninguna regla al vacio.

    Es la misma comprobacion que hacia test_humo, ahora contra el registro
    explicito: si alguien escribe una regla con la ruta mal, o monta un router
    sin registrarlo, se ve aqui.
    """
    import app.main  # noqa: F401  — montar() llena el registro al importarse

    declaradas = set(acceso.REGLAS) | {
        (metodo, ruta) for metodo, ruta in acceso.LECTURAS
    }
    fantasma = sorted(declaradas - acceso._RUTAS_CONOCIDAS)
    assert not fantasma, f"reglas que no corresponden a ninguna ruta: {fantasma}"


# ── La raiz del router: el mismo fallo, otra forma ───────────────────────────
# Encontrado el 2026-11-29 escribiendo las reglas de /api/evidencias. El
# arreglo del 26 dejaba un caso fuera: una ruta declarada `@router.get("")`
# —la raiz del router, como `GET /api/clientes`— tiene `path == ""` en la
# version nueva, y ruta_de() trataba la cadena vacia como "no se sabe" y
# devolvia "". Resultado: 18 de las 91 reglas no se aplicaban, entre ellas
# GET /api/clientes y POST /api/pagos. Mismo sintoma que el hallazgo original
# y ningun error visible.


@pytest.fixture
def app_con_raiz():
    """Un router con una ruta en su propia raiz, como los 29 del proyecto."""
    r = APIRouter()

    @r.get("")
    def listar(request: Request):
        return {"ruta": acceso.ruta_de(request)}

    app = FastAPI()
    app.include_router(r, prefix="/api/evidencias")
    acceso.registrar_rutas(r, "/api/evidencias")
    return app


def test_una_ruta_en_la_raiz_del_router_se_resuelve(app_con_raiz):
    c = TestClient(app_con_raiz)
    assert c.get("/api/evidencias").json()["ruta"] == "/api/evidencias"


def test_la_raiz_se_resuelve_con_el_path_relativo_de_fastapi_nuevo(app_con_raiz):
    """La prueba del hallazgo: `path == ""` no es "ruta desconocida"."""
    for ruta in app_con_raiz.routes:
        if getattr(ruta, "path", None) == "/api/evidencias":
            ruta.path = ""
            break

    c = TestClient(app_con_raiz)
    assert c.get("/api/evidencias").json()["ruta"] == "/api/evidencias", (
        "una ruta en la raiz del router se tomaba por desconocida"
    )


# ── La comprobacion mecanica: TODA regla tiene que resolverse ────────────────

class _UrlFalsa:
    def __init__(self, camino):
        self.path = camino


class _PeticionFalsa:
    """Lo minimo que lee ruta_de(): scope["route"].path y url.path."""

    def __init__(self, path_de_la_ruta, url):
        objeto = type("RutaFalsa", (), {"path": path_de_la_ruta})()
        self.scope = {"route": objeto}
        self.url = _UrlFalsa(url)


def _prefijo_de(ruta_completa):
    """El prefijo con el que se monto, el mas largo que encaje."""
    candidatos = [
        p for p in acceso._PREFIJOS
        if ruta_completa == p or ruta_completa.startswith(p + "/")
    ]
    return max(candidatos, key=len) if candidatos else None


@pytest.mark.parametrize("relativo", [True, False], ids=["fastapi-nuevo", "fastapi-viejo"])
def test_toda_regla_declarada_se_resuelve_de_verdad(relativo):
    """Que la regla exista no basta: ruta_de() tiene que devolverla.

    test_las_reglas_apuntan_a_rutas_que_existen() comprueba el registro —que
    la ruta de la regla corresponde a un endpoint—, no la resolucion en
    caliente. Esa diferencia es la que dejo pasar el fallo de la raiz del
    router: las 18 reglas existian y apuntaban bien, y aun asi no se aplicaba
    ninguna. Esta prueba recorre las dos formas del atributo `path`.
    """
    import app.main  # noqa: F401  — montar() llena los prefijos al importarse

    declaradas = sorted(set(acceso.REGLAS) | set(acceso.LECTURAS))
    assert declaradas, "sin reglas que comprobar, la prueba no vale nada"

    rotas = []
    for metodo, ruta in declaradas:
        prefijo = _prefijo_de(ruta)
        if prefijo is None:
            rotas.append((metodo, ruta, "sin prefijo registrado"))
            continue
        path = ruta[len(prefijo):] if relativo else ruta
        # La URL que llegaria de verdad: la plantilla con un valor dentro.
        url = re.sub(r"\{[^}]+\}", "7", ruta)
        obtenida = acceso.ruta_de(_PeticionFalsa(path, url))
        if obtenida != ruta:
            rotas.append((metodo, ruta, f"devolvio {obtenida!r}"))

    assert not rotas, (
        f"{len(rotas)} de {len(declaradas)} reglas no se resuelven, "
        f"asi que su modulo no se aplica: {rotas}"
    )
