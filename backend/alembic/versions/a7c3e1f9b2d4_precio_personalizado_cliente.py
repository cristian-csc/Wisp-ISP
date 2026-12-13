"""Precio personalizado por cliente (cuota negociada)

Agrega la columna opcional `clientes.precio_personalizado`. Si está puesta, es
la cuota mensual que paga ese cliente (reemplaza al precio del plan y las TV);
vacía = se usa el precio del plan como siempre. Para los clientes "raros" que
pagan un monto acordado distinto al de su plan, sin cambiarle el plan (que
afectaría a todos). Todo lo que calcula el monto pasa por app/billing.py, así
que el bot, el recibo y los reportes toman el valor correcto automáticamente.

Es aditivo: solo agrega una columna nullable. No modifica ni borra nada.

Revision ID: a7c3e1f9b2d4
Revises: f6a2b4c8d9e1
Create Date: 2026-12-13
"""
from alembic import op
import sqlalchemy as sa


revision = 'a7c3e1f9b2d4'
down_revision = 'f6a2b4c8d9e1'
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column('clientes', sa.Column('precio_personalizado', sa.Float(), nullable=True))


def downgrade() -> None:
    op.drop_column('clientes', 'precio_personalizado')
