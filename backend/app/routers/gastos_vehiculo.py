"""Gastos de flota que NO son combustible: cambio de aceite, taller mecánico,
llantas/parchado, repuestos y otros. El personal de campo los registra desde la
app (elige unidad, tipo, monto, descripción y foto opcional de la boleta) y
gerencia también desde el panel. Entra directo (sin aprobación). Gerencia ve el
detalle, el reporte mensual por unidad (combustible + gastos) y puede borrar un
gasto equivocado (se borra también su foto).

El combustible sigue en su propio módulo (/combustible) sin tocar; esto lo
complementa."""
import os
from datetime import date, datetime
from zoneinfo import ZoneInfo
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, Form, Query
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session
from sqlalchemy import func

from ..database import get_db
from .. import models, schemas
from .auth import get_current_user, require_roles
from ..almacen_fotos import guardar_imagen, borrar_imagen

router = APIRouter()

SOLO_GERENCIA = require_roles(models.RolUsuario.admin)
# Quién puede registrar un gasto: los técnicos (y el admin). Las vendedoras de
# campo NO registran gastos de flota, igual que con el combustible.
PUEDEN_REGISTRAR = require_roles(
    models.RolUsuario.admin,
    models.RolUsuario.tecnico,
)

# Tipos válidos. Si mañana aparece otro, se agrega aquí (y a la lista del panel
# y la app). La etiqueta la pone el frontend; aquí solo se valida el código.
TIPOS = {"aceite", "taller", "llantas", "repuestos", "otro"}

_TZ_LIMA = ZoneInfo("America/Lima")


def _rango_mes(mes: str) -> tuple[date, date]:
    """'YYYY-MM' -> (primer día del mes, primer día del mes siguiente)."""
    anio, m = map(int, mes.split("-"))
    inicio = date(anio, m, 1)
    fin = date(anio + 1, 1, 1) if m == 12 else date(anio, m + 1, 1)
    return inicio, fin


def _out(g: models.GastoVehiculo, placa: Optional[str] = None,
         nombre: Optional[str] = None) -> dict:
    return {
        "id": g.id,
        "unidad_id": g.unidad_id,
        "tipo": g.tipo,
        "monto": g.monto,
        "fecha": g.fecha,
        "descripcion": g.descripcion,
        "tiene_foto_boleta": bool(g.foto_boleta_ruta),
        "registrado_por": g.registrado_por,
        "creado_en": g.creado_en,
        "unidad_placa": placa,
        "registrado_por_nombre": nombre,
    }


@router.post("", response_model=schemas.GastoVehiculoOut, status_code=201)
def registrar_gasto(
    unidad_id: int = Form(...),
    tipo: str = Form(...),
    monto: float = Form(...),
    descripcion: Optional[str] = Form(None),
    foto_boleta: Optional[UploadFile] = File(None),
    db: Session = Depends(get_db),
    current_user: models.Usuario = Depends(PUEDEN_REGISTRAR),
):
    tipo = (tipo or "").strip().lower()
    if tipo not in TIPOS:
        raise HTTPException(status_code=400, detail="Tipo de gasto no válido")
    if monto <= 0:
        raise HTTPException(status_code=400, detail="El monto debe ser mayor a 0")
    unidad = db.query(models.Unidad).filter(models.Unidad.id == unidad_id).first()
    if not unidad:
        raise HTTPException(status_code=404, detail="Unidad no encontrada")
    if not unidad.activo:
        raise HTTPException(status_code=400, detail="Esa unidad está desactivada")

    # La foto es opcional: a veces el llantero o un repuesto no da boleta.
    ruta_boleta = guardar_imagen(foto_boleta, "gastos_vehiculo") if foto_boleta else None

    gasto = models.GastoVehiculo(
        unidad_id=unidad_id,
        tipo=tipo,
        monto=round(monto, 2),
        fecha=datetime.now(_TZ_LIMA).date(),
        descripcion=(descripcion or "").strip() or None,
        foto_boleta_ruta=ruta_boleta,
        registrado_por=current_user.id,
    )
    db.add(gasto)
    db.commit()
    db.refresh(gasto)
    return _out(gasto, placa=unidad.placa, nombre=current_user.nombre)


@router.get("", response_model=dict)
def list_gastos(
    page: int = Query(1, ge=1),
    per_page: int = Query(20, ge=1, le=100),
    mes: Optional[str] = Query(None, description="YYYY-MM"),
    unidad_id: Optional[int] = Query(None),
    tipo: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    current_user: models.Usuario = Depends(SOLO_GERENCIA),
):
    q = db.query(models.GastoVehiculo)
    if mes:
        inicio, fin = _rango_mes(mes)
        q = q.filter(models.GastoVehiculo.fecha >= inicio,
                     models.GastoVehiculo.fecha < fin)
    if unidad_id:
        q = q.filter(models.GastoVehiculo.unidad_id == unidad_id)
    if tipo:
        q = q.filter(models.GastoVehiculo.tipo == tipo.strip().lower())

    total = q.count()
    filas = (q.order_by(models.GastoVehiculo.fecha.desc(),
                        models.GastoVehiculo.id.desc())
             .offset((page - 1) * per_page).limit(per_page).all())

    unidad_ids = {g.unidad_id for g in filas}
    user_ids = {g.registrado_por for g in filas if g.registrado_por}
    placas = dict(db.query(models.Unidad.id, models.Unidad.placa)
                  .filter(models.Unidad.id.in_(unidad_ids)).all()) if unidad_ids else {}
    nombres = dict(db.query(models.Usuario.id, models.Usuario.nombre)
                   .filter(models.Usuario.id.in_(user_ids)).all()) if user_ids else {}

    return {
        "total": total,
        "page": page,
        "per_page": per_page,
        "pages": (total + per_page - 1) // per_page,
        "items": [_out(g, placas.get(g.unidad_id), nombres.get(g.registrado_por)) for g in filas],
    }


@router.get("/reporte-flota", response_model=List[schemas.ReporteFlotaUnidad])
def reporte_flota(
    mes: str = Query(..., description="YYYY-MM"),
    db: Session = Depends(get_db),
    current_user: models.Usuario = Depends(SOLO_GERENCIA),
):
    """Gasto total de cada unidad en el mes: combustible + gastos, con el
    desglose por tipo de gasto. Lista las unidades que tuvieron algún movimiento
    (combustible o gasto) ese mes, ordenadas por gasto total de mayor a menor."""
    inicio, fin = _rango_mes(mes)

    # Combustible por unidad.
    comb = dict(
        db.query(models.RecargaCombustible.unidad_id,
                 func.coalesce(func.sum(models.RecargaCombustible.monto), 0.0))
        .filter(models.RecargaCombustible.fecha >= inicio,
                models.RecargaCombustible.fecha < fin)
        .group_by(models.RecargaCombustible.unidad_id)
        .all()
    )

    # Gastos por unidad y por tipo.
    gastos_rows = (
        db.query(models.GastoVehiculo.unidad_id, models.GastoVehiculo.tipo,
                 func.coalesce(func.sum(models.GastoVehiculo.monto), 0.0))
        .filter(models.GastoVehiculo.fecha >= inicio,
                models.GastoVehiculo.fecha < fin)
        .group_by(models.GastoVehiculo.unidad_id, models.GastoVehiculo.tipo)
        .all()
    )
    gastos_por_unidad: dict[int, dict[str, float]] = {}
    for uid, tipo, total in gastos_rows:
        gastos_por_unidad.setdefault(uid, {})[tipo] = round(float(total), 2)

    unidad_ids = set(comb) | set(gastos_por_unidad)
    if not unidad_ids:
        return []

    unidades = {
        u.id: u for u in
        db.query(models.Unidad).filter(models.Unidad.id.in_(unidad_ids)).all()
    }

    salida = []
    for uid in unidad_ids:
        u = unidades.get(uid)
        if not u:
            continue
        combustible = round(float(comb.get(uid, 0.0)), 2)
        por_tipo = gastos_por_unidad.get(uid, {})
        gastos_total = round(sum(por_tipo.values()), 2)
        salida.append({
            "unidad_id": uid,
            "placa": u.placa,
            "marca": u.marca,
            "modelo": u.modelo,
            "combustible": combustible,
            "gastos": gastos_total,
            "por_tipo": [{"tipo": t, "total": v} for t, v in sorted(por_tipo.items())],
            "total": round(combustible + gastos_total, 2),
        })
    salida.sort(key=lambda x: x["total"], reverse=True)
    return salida


@router.get("/{gasto_id}/foto-boleta")
def foto_boleta(gasto_id: int, db: Session = Depends(get_db),
                current_user: models.Usuario = Depends(SOLO_GERENCIA)):
    gasto = db.query(models.GastoVehiculo).filter(
        models.GastoVehiculo.id == gasto_id).first()
    ruta = gasto.foto_boleta_ruta if gasto else None
    if not ruta or not os.path.isfile(ruta):
        raise HTTPException(status_code=404, detail="Sin foto")
    return FileResponse(ruta)


@router.delete("/{gasto_id}", status_code=204)
def eliminar_gasto(
    gasto_id: int,
    db: Session = Depends(get_db),
    current_user: models.Usuario = Depends(SOLO_GERENCIA),
):
    gasto = db.query(models.GastoVehiculo).filter(
        models.GastoVehiculo.id == gasto_id).first()
    if not gasto:
        raise HTTPException(status_code=404, detail="Gasto no encontrado")
    borrar_imagen(gasto.foto_boleta_ruta)
    db.delete(gasto)
    db.commit()
