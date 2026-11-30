"""Registro de quien consulto o se llevo un dato sensible.

Dos usos hoy: la descarga de una foto del archivo de evidencias y la consulta
de un documento al proveedor. Los dos escriben en `bitacora_acceso`.

El dia se calcula SIEMPRE con hora de Lima y en un solo sitio. Si cada
endpoint llamara a date.today() por su cuenta, el dia dependeria de la zona
del contenedor, y un contenedor en UTC partiria la cuota diaria de cada tarde
en dos: a las 19:00 de Juliaca ya es el dia siguiente en UTC.
"""
import logging
from datetime import date, datetime
from typing import Optional
from zoneinfo import ZoneInfo

from sqlalchemy.orm import Session

from . import models

logger = logging.getLogger(__name__)

_TZ_LIMA = ZoneInfo("America/Lima")


def hoy_en_lima() -> date:
    """El dia que cuenta para las cuotas y la bitacora."""
    return datetime.now(_TZ_LIMA).date()


def registrar(
    db: Session,
    usuario_id: Optional[int],
    accion: str,
    objeto: str,
    detalle: Optional[str] = None,
    *,
    confirmar: bool = True,
) -> None:
    """Apunta una linea en la bitacora.

    No levanta nunca. Un fallo al escribir la bitacora no puede tumbar la
    peticion que la genero: la descarga ya salio y el alta de un cliente no
    se puede quedar a medias porque falle una linea de registro. El fallo se
    deja en el log de la aplicacion, que para eso se configuro.

    `confirmar=False` para cuando quien llama va a hacer commit de todas
    formas y quiere que la linea entre en la misma transaccion.
    """
    try:
        db.add(models.BitacoraAcceso(
            usuario_id=usuario_id,
            accion=accion,
            objeto=objeto,
            detalle=detalle,
            dia=hoy_en_lima(),
        ))
        if confirmar:
            db.commit()
    except Exception:
        logger.exception("No se pudo registrar en la bitacora: %s %s", accion, objeto)
        try:
            db.rollback()
        except Exception:
            pass


def cuantas_hoy(db: Session, usuario_id: Optional[int], accion: str) -> int:
    """Cuantas veces hizo hoy esta cuenta esta accion.

    Compara `dia` (Date) con un date: ni un lado ni el otro llevan zona, asi
    que no hay forma de que esto reviente en PostgreSQL y pase en SQLite.
    """
    return (
        db.query(models.BitacoraAcceso)
        .filter(
            models.BitacoraAcceso.usuario_id == usuario_id,
            models.BitacoraAcceso.accion == accion,
            models.BitacoraAcceso.dia == hoy_en_lima(),
        )
        .count()
    )
