"""Gastos de flota que no son combustible

Crea la tabla `gastos_vehiculo` (cambio de aceite, taller mecánico, llantas,
repuestos y otros gastos de cada unidad) y agrega al grupo «Flota» del panel
un módulo nuevo «Gastos» (ruta /gastos-vehiculo), solo para el administrador.
El combustible y sus tablas no se tocan.

Todo es aditivo: ninguna tabla ni columna existente se modifica ni se borra.

Revision ID: e5f1a2b3c4d7
Revises: d1a2b3c4e5f6
Create Date: 2026-12-08
"""
from alembic import op
import sqlalchemy as sa


revision = 'e5f1a2b3c4d7'
down_revision = 'd1a2b3c4e5f6'
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        'gastos_vehiculo',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('unidad_id', sa.Integer(), sa.ForeignKey('unidades.id'), nullable=False),
        sa.Column('tipo', sa.String(length=20), nullable=False),
        sa.Column('monto', sa.Float(), nullable=False),
        sa.Column('fecha', sa.Date(), nullable=False),
        sa.Column('descripcion', sa.Text(), nullable=True),
        sa.Column('foto_boleta_ruta', sa.String(length=500), nullable=True),
        sa.Column('registrado_por', sa.Integer(), sa.ForeignKey('usuarios.id'), nullable=True),
        sa.Column('creado_en', sa.DateTime(timezone=True), server_default=sa.func.now()),
    )
    op.create_index('ix_gastos_vehiculo_unidad_id', 'gastos_vehiculo', ['unidad_id'])
    op.create_index('ix_gastos_vehiculo_tipo', 'gastos_vehiculo', ['tipo'])
    op.create_index('ix_gastos_vehiculo_fecha', 'gastos_vehiculo', ['fecha'])
    op.create_index('ix_gastos_vehiculo_registrado_por', 'gastos_vehiculo', ['registrado_por'])

    # ── Menú del panel: módulo «Gastos» dentro del grupo «Flota» que ya existe ──
    conn = op.get_bind()
    conn.execute(sa.text("""
        INSERT INTO modulos (clave, nombre, modulo_padre_id, plataforma, audiencia, ruta, icono, orden)
        SELECT 'panel.gastos_vehiculo', 'Gastos', p.id, 'panel', 'personal',
               '/gastos-vehiculo', 'solar:wrench-linear',
               (SELECT COALESCE(MAX(orden), 0) + 1 FROM modulos WHERE plataforma = 'panel')
        FROM modulos_padre p WHERE p.plataforma = 'panel' AND p.nombre = 'Flota'
    """))
    conn.execute(sa.text("""
        INSERT INTO rol_modulo (rol_id, modulo_id, orden, es_central)
        SELECT r.id, m.id,
               (SELECT COALESCE(MAX(rm.orden), 0) + 1 FROM rol_modulo rm WHERE rm.rol_id = r.id),
               false
        FROM roles r, modulos m
        WHERE r.clave = 'admin' AND m.clave = 'panel.gastos_vehiculo'
    """))


def downgrade() -> None:
    conn = op.get_bind()
    conn.execute(sa.text(
        "DELETE FROM rol_modulo WHERE modulo_id IN "
        "(SELECT id FROM modulos WHERE clave = 'panel.gastos_vehiculo')"
    ))
    conn.execute(sa.text(
        "DELETE FROM modulos WHERE clave = 'panel.gastos_vehiculo'"
    ))
    op.drop_index('ix_gastos_vehiculo_registrado_por', table_name='gastos_vehiculo')
    op.drop_index('ix_gastos_vehiculo_fecha', table_name='gastos_vehiculo')
    op.drop_index('ix_gastos_vehiculo_tipo', table_name='gastos_vehiculo')
    op.drop_index('ix_gastos_vehiculo_unidad_id', table_name='gastos_vehiculo')
    op.drop_table('gastos_vehiculo')
