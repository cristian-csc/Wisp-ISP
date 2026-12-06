"""Ajustes del sistema editables desde el panel (tabla `configuracion`).

Un solo sitio que sabe leer/guardar un ajuste y, con eso, armar el bloque de
"Formas de pago" que va en todos los mensajes de WhatsApp. Vive aparte de
mensajeria.py —que a proposito no toca la base de datos— porque esto si la
necesita.
"""
from __future__ import annotations

from sqlalchemy.orm import Session

from . import models
from .config import settings

# Clave del texto de formas de pago en la tabla `configuracion`.
CLAVE_FORMAS_PAGO = "formas_pago"

# Tope del texto editable. Es largo de sobra para dos o tres Yapes, una tienda
# y la linea de consultas; el tope existe para que no se pueda pegar algo
# enorme que luego viaja en cada mensaje.
MAX_FORMAS_PAGO = 1500


def obtener(db: Session, clave: str, defecto: str = "") -> str:
    """El valor guardado para una clave, o `defecto` si no hay nada."""
    fila = (
        db.query(models.Configuracion)
        .filter(models.Configuracion.clave == clave)
        .first()
    )
    if fila is None or fila.valor is None:
        return defecto
    return fila.valor


def guardar(db: Session, clave: str, valor: str) -> None:
    """Crea o actualiza el valor de una clave. Hace commit."""
    fila = (
        db.query(models.Configuracion)
        .filter(models.Configuracion.clave == clave)
        .first()
    )
    if fila is None:
        db.add(models.Configuracion(clave=clave, valor=valor))
    else:
        fila.valor = valor
    db.commit()


def _defecto_formas_pago() -> str:
    """Si el admin todavia no escribio el texto, no mandar un mensaje sin
    ninguna forma de pago: se cae al numero de la empresa, como estaba antes de
    que esto fuera editable."""
    tel = settings.PHONE_CONTACTO
    return f"📱 *Yape / Plin:* {tel}\n📞 Consultas: {tel}"


def bloque_formas_pago(db: Session) -> str:
    """El bloque "💳 Formas de pago" tal como entra en los mensajes.

    El texto (Yapes, tienda, consultas) lo escribe el admin en
    Configuracion -> WhatsApp. El encabezado "💳 *Formas de pago:*" lo pone el
    sistema, para que no haya que escribirlo a mano ni se duplique. No lleva
    salto final: cada mensaje decide el espacio que va despues.
    """
    texto = (obtener(db, CLAVE_FORMAS_PAGO, "") or "").strip()
    if not texto:
        texto = _defecto_formas_pago()
    return f"💳 *Formas de pago:*\n{texto}"
