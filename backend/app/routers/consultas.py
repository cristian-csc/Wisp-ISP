"""Consulta automática del nombre a partir del documento.

La hace SIEMPRE el backend, nunca la web ni el móvil directamente: el token del
proveedor viajaría dentro del APK y cualquiera podría extraerlo y gastar la
cuota. Como todo pasa por aquí, además se lleva una cuenta única del consumo.

Nada de esto puede impedir dar de alta un cliente: si la cuota se agotó, el
proveedor no responde o el documento no existe, se devuelve un motivo claro y
el formulario deja escribir el nombre a mano, igual que antes.
"""

import logging
import re
from datetime import date

import httpx
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from ..config import settings
from ..database import get_db
from .. import bitacora, models
from .auth import get_current_user, require_roles

logger = logging.getLogger(__name__)
router = APIRouter()

_DNI_RE = re.compile(r'^\d{8}$')
_RUC_RE = re.compile(r'^(10|15|17|20)\d{9}$')


def _contador(db: Session) -> models.ConsultaDocumentoMes:
    """La fila del mes en curso, creándola la primera vez."""
    hoy = date.today()
    fila = (
        db.query(models.ConsultaDocumentoMes)
        .filter(
            models.ConsultaDocumentoMes.anio == hoy.year,
            models.ConsultaDocumentoMes.mes == hoy.month,
        )
        .first()
    )
    if not fila:
        fila = models.ConsultaDocumentoMes(anio=hoy.year, mes=hoy.month, cantidad=0)
        db.add(fila)
        db.commit()
        db.refresh(fila)
    return fila


@router.get("/uso")
def uso_del_mes(
    db: Session = Depends(get_db),
    current_user: models.Usuario = Depends(get_current_user),
):
    """Cuántas consultas van este mes, para mostrarlo en el panel."""
    fila = _contador(db)
    limite = settings.CONSULTAS_LIMITE_MENSUAL
    return {
        "usadas": fila.cantidad,
        "limite": limite,
        "restantes": max(0, limite - fila.cantidad),
        "aviso": fila.cantidad >= settings.CONSULTAS_AVISO_DESDE,
        "agotado": fila.cantidad >= limite,
        "anio": fila.anio,
        "mes": fila.mes,
        "configurado": bool(settings.APISPERU_TOKEN),
    }


# Los mismos tipos de cuenta que POST /api/clientes. El modulo lo pone
# acceso.py con _ALTA_CLIENTES, que es la misma regla que el alta usa.
_PUEDE_DAR_DE_ALTA = require_roles(
    models.RolUsuario.admin,
    models.RolUsuario.atencion_cliente,
    models.RolUsuario.vendedor_campo,
    models.RolUsuario.tecnico,
)

ACCION_CONSULTA = "consulta.documento"


@router.get("/documento")
def consultar_documento(
    tipo: str = Query(..., pattern="^(dni|ruc)$"),
    numero: str = Query(..., min_length=8, max_length=11),
    db: Session = Depends(get_db),
    current_user: models.Usuario = Depends(_PUEDE_DAR_DE_ALTA),
):
    """Devuelve el nombre asociado a un DNI o la razón social de un RUC.

    Respuesta siempre con la misma forma:
      { encontrado: bool, nombre: str|None, origen: str, motivo: str|None, uso: {...} }

    `origen` dice de dónde salió el dato: 'sistema' si ya era cliente,
    'proveedor' si se consultó, o el motivo por el que no se pudo.
    """
    numero = numero.strip()
    patron = _DNI_RE if tipo == "dni" else _RUC_RE
    if not patron.match(numero):
        return {
            "encontrado": False,
            "nombre": None,
            "origen": "formato",
            "motivo": "El DNI debe tener 8 dígitos"
            if tipo == "dni"
            else "El RUC debe tener 11 dígitos y empezar en 10, 15, 17 o 20",
            "uso": uso_del_mes(db, current_user),
        }

    # 0 ─ Tope diario de esta cuenta.
    #
    # El limite mensual de arriba es de la empresa: no impide que una sola
    # cuenta se lo gaste entero resolviendo nombres de DNI que no son de
    # ningun cliente. Este es por empleado y por dia.
    #
    # Va aqui, antes de la rama "ya es cliente": esa rama tambien devuelve el
    # nombre de una persona, asi que tambien cuenta. Un documento mal escrito
    # no, porque ahi no se resolvio nada (ya salio arriba por "formato").
    #
    # Se corta con 429 y no con 403: no es falta de permiso, es cuota agotada,
    # y el panel distingue las dos cosas. El alta de clientes NO se rompe — el
    # frontend ya cae a "escribe el nombre a mano" ante cualquier error de la
    # consulta, que es la regla de este modulo desde el principio.
    tope = settings.CONSULTAS_TOPE_DIARIO
    if tope > 0 and bitacora.cuantas_hoy(db, current_user.id, ACCION_CONSULTA) >= tope:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=(
                f"Llegaste a las {tope} consultas de documento de hoy. "
                "Escribe el nombre a mano; mañana se reinicia."
            ),
        )

    # Quien consulto que documento y cuando. Antes solo quedaba un contador
    # mensual agregado, que no permite ver si una cuenta esta raspando la base
    # de DNI. Se anota la consulta, no su resultado: lo que importa es que
    # alguien pidio resolver ese documento.
    bitacora.registrar(
        db, current_user.id, ACCION_CONSULTA, f"{tipo}:{numero}",
        f"consultado por {current_user.email}",
    )

    # 1 ─ ¿Ya es cliente nuestro? No gasta consulta y además avisa del duplicado.
    columna = models.Cliente.dni if tipo == "dni" else models.Cliente.ruc
    ya = db.query(models.Cliente).filter(columna == numero).first()
    if ya:
        return {
            "encontrado": True,
            "nombre": ya.nombre if tipo == "ruc" else (ya.responsable_nombre or ya.nombre),
            "origen": "sistema",
            "motivo": f"Ya está registrado como cliente: {ya.nombre}",
            "cliente_id": ya.id,
            "uso": uso_del_mes(db, current_user),
        }

    if not settings.APISPERU_TOKEN:
        return {
            "encontrado": False,
            "nombre": None,
            "origen": "sin_token",
            "motivo": "La consulta automática no está configurada",
            "uso": uso_del_mes(db, current_user),
        }

    # 2 ─ ¿Queda cuota?
    fila = _contador(db)
    if fila.cantidad >= settings.CONSULTAS_LIMITE_MENSUAL:
        return {
            "encontrado": False,
            "nombre": None,
            "origen": "sin_cuota",
            "motivo": (
                f"Se agotaron las {settings.CONSULTAS_LIMITE_MENSUAL} consultas de este mes. "
                "Escribe el nombre a mano."
            ),
            "uso": uso_del_mes(db, current_user),
        }

    # 3 ─ Consultar al proveedor
    url = f"{settings.APISPERU_URL}/{tipo}/{numero}"
    try:
        with httpx.Client(timeout=8.0) as cli:
            r = cli.get(url, params={"token": settings.APISPERU_TOKEN})
    except Exception as e:  # red caída, DNS, timeout…
        logger.warning("Consulta %s %s falló: %s", tipo, numero, e)
        return {
            "encontrado": False,
            "nombre": None,
            "origen": "sin_respuesta",
            "motivo": "El servicio de consulta no responde. Escribe el nombre a mano.",
            "uso": uso_del_mes(db, current_user),
        }

    # La consulta se gastó apenas el proveedor contestó, haya encontrado o no.
    fila.cantidad += 1
    db.commit()
    db.refresh(fila)

    if r.status_code == 404:
        return {
            "encontrado": False,
            "nombre": None,
            "origen": "no_existe",
            "motivo": "No se encontró ese documento",
            "uso": uso_del_mes(db, current_user),
        }
    if r.status_code != 200:
        logger.warning("Consulta %s %s devolvió %s", tipo, numero, r.status_code)
        return {
            "encontrado": False,
            "nombre": None,
            "origen": "error_proveedor",
            "motivo": "El servicio de consulta devolvió un error. Escribe el nombre a mano.",
            "uso": uso_del_mes(db, current_user),
        }

    datos = r.json()
    if tipo == "dni":
        partes = [
            (datos.get("nombres") or "").strip(),
            (datos.get("apellidoPaterno") or "").strip(),
            (datos.get("apellidoMaterno") or "").strip(),
        ]
        nombre = " ".join(p for p in partes if p).title()
    else:
        nombre = (datos.get("razonSocial") or "").strip()

    if not nombre:
        return {
            "encontrado": False,
            "nombre": None,
            "origen": "no_existe",
            "motivo": "No se encontró ese documento",
            "uso": uso_del_mes(db, current_user),
        }

    salida = {
        "encontrado": True,
        "nombre": nombre,
        "origen": "proveedor",
        "motivo": None,
        "uso": uso_del_mes(db, current_user),
    }
    if tipo == "ruc":
        # Datos públicos de la empresa, útiles para que el operador confirme
        salida["estado"] = datos.get("estado")
        salida["condicion"] = datos.get("condicion")
        salida["direccion"] = datos.get("direccion")
    return salida
