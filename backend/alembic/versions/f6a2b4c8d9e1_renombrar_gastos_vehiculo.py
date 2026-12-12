"""Renombrar el módulo de flota «Gastos» a «Gastos del vehículo»

En el menú había dos ítems llamados «Gastos»: el de Finanzas (ruta /gastos) y
el de Flota (ruta /gastos-vehiculo). Tener el mismo nombre dos veces confunde a
quien usa el panel. Este cambio solo actualiza el texto que se muestra del
módulo de Flota para distinguirlo; no toca rutas, permisos ni datos.

Es aditivo: un UPDATE de un rótulo. No crea ni borra tablas, columnas ni filas.

Revision ID: f6a2b4c8d9e1
Revises: e5f1a2b3c4d7
Create Date: 2026-12-12
"""
from alembic import op
import sqlalchemy as sa


revision = 'f6a2b4c8d9e1'
down_revision = 'e5f1a2b3c4d7'
branch_labels = None
depends_on = None


def upgrade() -> None:
    conn = op.get_bind()
    conn.execute(sa.text(
        "UPDATE modulos SET nombre = 'Gastos del vehículo' "
        "WHERE clave = 'panel.gastos_vehiculo'"
    ))


def downgrade() -> None:
    conn = op.get_bind()
    conn.execute(sa.text(
        "UPDATE modulos SET nombre = 'Gastos' "
        "WHERE clave = 'panel.gastos_vehiculo'"
    ))
