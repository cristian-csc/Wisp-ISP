"""La libreria de tokens: PyJWT en vez de python-jose.

python-jose 3.3.0 llevaba fijado desde el principio y arrastra CVEs: dos de
agotamiento de recursos al decodificar (CVE-2024-29370 y CVE-2024-33664,
corregidas en 3.4.0) y una de confusion de algoritmo (CVE-2024-33663) cuya
correccion upstream no esta clara ni en 3.5.0. El proyecto solo necesita
HS256 con un secreto fijo, asi que se cambia a PyJWT, que es la libreria
mantenida.

Lo que estas pruebas fijan, y es lo que importa del cambio:

  1. un token emitido ANTES del despliegue sigue valiendo, asi que nadie
     tiene que volver a iniciar sesion;
  2. alg=none se rechaza. Es la familia de fallos por la que se hace el
     cambio: un token sin firma no puede valer nunca;
  3. solo se acepta el algoritmo configurado, no cualquiera que diga el
     token.
"""
import base64
import hashlib
import hmac
import json
from datetime import datetime, timedelta, timezone

import pytest

from app.config import settings
from app.routers import auth as auth_router


def _b64(datos: bytes) -> str:
    return base64.urlsafe_b64encode(datos).rstrip(b"=").decode()


def _armar_token(payload: dict, alg: str = "HS256", secreto: str = None) -> str:
    """Un JWT HS256 hecho a mano, sin usar ninguna libreria de JWT.

    Se hace a mano a proposito: asi la prueba de compatibilidad no depende de
    que python-jose siga instalado despues de quitarlo de requirements. Un
    token HS256 es esto y nada mas, y es exactamente lo que emitia jose.
    """
    cabecera = _b64(json.dumps({"alg": alg, "typ": "JWT"}).encode())
    cuerpo = _b64(json.dumps(payload).encode())
    firmado = f"{cabecera}.{cuerpo}"
    clave = (secreto or settings.SECRET_KEY).encode()
    if alg == "none":
        return f"{firmado}."
    digest = {"HS256": hashlib.sha256, "HS512": hashlib.sha512}[alg]
    firma = hmac.new(clave, firmado.encode(), digest).digest()
    return f"{firmado}.{_b64(firma)}"


def _leer(token: str) -> dict:
    """Decodifica como lo hace el sistema de verdad."""
    import jwt

    return jwt.decode(
        token, settings.SECRET_KEY, algorithms=[settings.ALGORITHM],
    )


# -- Lo normal ---------------------------------------------------------------

def test_el_token_que_emite_el_sistema_se_valida():
    token = auth_router.create_access_token({"sub": "jefe@wisp.test"})
    assert _leer(token)["sub"] == "jefe@wisp.test"


def test_el_token_lleva_caducidad():
    token = auth_router.create_access_token({"sub": "a@wisp.test"})
    exp = _leer(token)["exp"]
    esperado = (
        datetime.now(timezone.utc)
        + timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES)
    ).timestamp()
    # Un minuto de holgura: lo que se comprueba es que no haya un desfase de
    # horas, que es lo que produciria confundir hora local con UTC.
    assert abs(exp - esperado) < 60, (
        "la caducidad esta desplazada %d segundos: parece hora local y no UTC"
        % (exp - esperado)
    )


def test_la_caducidad_corta_de_verdad():
    import jwt

    token = auth_router.create_access_token(
        {"sub": "a@wisp.test"}, expires_delta=timedelta(seconds=-10),
    )
    with pytest.raises(jwt.ExpiredSignatureError):
        _leer(token)


# -- Compatibilidad: nadie vuelve a iniciar sesion ---------------------------

def test_un_token_emitido_antes_del_despliegue_sigue_valiendo():
    """La razon de que el cambio de libreria no eche a nadie fuera.

    Es el mismo HS256 con el mismo secreto, asi que el token que un empleado
    tiene en el navegador desde esta manana se sigue validando. Si esto
    fallara, todo el personal tendria que iniciar sesion otra vez al
    desplegar.
    """
    vence = int(
        (datetime.now(timezone.utc) + timedelta(hours=8)).timestamp()
    )
    legado = _armar_token({"sub": "oficina@wisp.test", "exp": vence})
    assert _leer(legado)["sub"] == "oficina@wisp.test"


def test_un_token_hecho_por_python_jose_sigue_valiendo():
    """Lo mismo, pero contra la libreria vieja de verdad.

    Se salta cuando python-jose ya no esta instalado, que es como tiene que
    quedar el entorno despues de este cambio.
    """
    jose_jwt = pytest.importorskip(
        "jose.jwt", reason="python-jose ya no esta instalado, que es el objetivo",
    )
    token = jose_jwt.encode(
        {
            "sub": "vieja@wisp.test",
            "exp": datetime.now(timezone.utc) + timedelta(hours=8),
        },
        settings.SECRET_KEY,
        algorithm=settings.ALGORITHM,
    )
    assert _leer(token)["sub"] == "vieja@wisp.test"


# -- La familia de fallos por la que se cambia -------------------------------

def test_un_token_sin_firma_no_vale():
    """alg=none. Un token que dice "no voy firmado" no puede valer nunca."""
    import jwt

    vence = int((datetime.now(timezone.utc) + timedelta(hours=8)).timestamp())
    sin_firma = _armar_token({"sub": "intruso@wisp.test", "exp": vence}, alg="none")
    with pytest.raises(jwt.PyJWTError):
        _leer(sin_firma)


def test_solo_se_acepta_el_algoritmo_configurado():
    """Firmado con el secreto bueno pero con otro algoritmo: no entra.

    Quien decide el algoritmo es el servidor, nunca el token.
    """
    import jwt

    vence = int((datetime.now(timezone.utc) + timedelta(hours=8)).timestamp())
    otro = _armar_token({"sub": "a@wisp.test", "exp": vence}, alg="HS512")
    with pytest.raises(jwt.PyJWTError):
        _leer(otro)


def test_un_token_firmado_con_otro_secreto_no_vale():
    import jwt

    vence = int((datetime.now(timezone.utc) + timedelta(hours=8)).timestamp())
    ajeno = _armar_token(
        {"sub": "a@wisp.test", "exp": vence}, secreto="otro-secreto-cualquiera",
    )
    with pytest.raises(jwt.PyJWTError):
        _leer(ajeno)


def test_un_token_manipulado_no_vale():
    import jwt

    token = auth_router.create_access_token({"sub": "normal@wisp.test"})
    cabecera, cuerpo, firma = token.split(".")
    otro_cuerpo = _b64(json.dumps({
        "sub": "admin@wisp.test",
        "exp": int((datetime.now(timezone.utc) + timedelta(hours=8)).timestamp()),
    }).encode())
    with pytest.raises(jwt.PyJWTError):
        _leer(f"{cabecera}.{otro_cuerpo}.{firma}")


# -- Que no quede nada de la libreria vieja ----------------------------------

def test_el_codigo_ya_no_importa_python_jose():
    """Que PyJWT funcione no basta: jose no puede seguir importandose en
    ningun camino, o volveria a entrar por la puerta de atras."""
    import pathlib

    raiz = pathlib.Path(auth_router.__file__).parent.parent
    culpables = []
    for fichero in raiz.rglob("*.py"):
        texto = fichero.read_text(encoding="utf-8")
        if "from jose" in texto or "import jose" in texto:
            culpables.append(str(fichero.relative_to(raiz)))
    assert not culpables, "todavia importan python-jose: %s" % culpables


def test_requirements_no_fija_python_jose():
    import pathlib

    req = pathlib.Path(auth_router.__file__).parent.parent.parent / "requirements.txt"
    # Solo las lineas que fijan algo: los comentarios de requirements.txt
    # explican POR QUE se dejo python-jose, y nombrarlo ahi no es fijarlo.
    fijadas = [
        l.strip() for l in req.read_text(encoding="utf-8").splitlines()
        if l.strip() and not l.strip().startswith("#")
    ]
    assert not [l for l in fijadas if "python-jose" in l], (
        "python-jose sigue fijado en requirements.txt: %s"
        % [l for l in fijadas if "python-jose" in l]
    )
    assert any("pyjwt" in l.lower() for l in fijadas), (
        "pyjwt tiene que estar fijado"
    )
