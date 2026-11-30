"""Bitacora de acceso a datos sensibles.

Una sola tabla nueva, `bitacora_acceso`. Nace con dos usos:

  - la descarga de una foto del archivo de evidencias (DNI, fachadas de
    domicilios, comprobantes de pago), que hasta ahora no dejaba rastro de
    quien se la llevo;
  - la consulta de un documento al proveedor, que se registra por empleado
    para poder ponerle un tope diario.

`dia` es una columna Date propia y no se deduce de `creado_en`: el dia que
cuenta para la cuota es el de Lima, y comparar un DateTime(timezone=True) con
un datetime sin zona es TypeError en PostgreSQL (hallazgo N-1).

Aditiva y no destructiva: no toca ninguna tabla ni dato existente.
"""
from alembic import op
import sqlalchemy as sa


revision = 'd4f8b2c60e13'
down_revision = 'c3e5f7a9b1d2'
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        'bitacora_acceso',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('usuario_id', sa.Integer(), nullable=True),
        sa.Column('accion', sa.String(length=60), nullable=False),
        sa.Column('objeto', sa.String(length=200), nullable=False),
        sa.Column('detalle', sa.Text(), nullable=True),
        sa.Column('dia', sa.Date(), nullable=False),
        sa.Column('creado_en', sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.ForeignKeyConstraint(['usuario_id'], ['usuarios.id']),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index(op.f('ix_bitacora_acceso_id'), 'bitacora_acceso', ['id'])
    op.create_index(op.f('ix_bitacora_acceso_usuario_id'), 'bitacora_acceso', ['usuario_id'])
    op.create_index(op.f('ix_bitacora_acceso_accion'), 'bitacora_acceso', ['accion'])
    op.create_index(op.f('ix_bitacora_acceso_dia'), 'bitacora_acceso', ['dia'])
    # El tope diario pregunta siempre por los tres a la vez.
    op.create_index(
        'ix_bitacora_cuota_diaria', 'bitacora_acceso', ['usuario_id', 'accion', 'dia'],
    )


def downgrade() -> None:
    op.drop_index('ix_bitacora_cuota_diaria', table_name='bitacora_acceso')
    op.drop_index(op.f('ix_bitacora_acceso_dia'), table_name='bitacora_acceso')
    op.drop_index(op.f('ix_bitacora_acceso_accion'), table_name='bitacora_acceso')
    op.drop_index(op.f('ix_bitacora_acceso_usuario_id'), table_name='bitacora_acceso')
    op.drop_index(op.f('ix_bitacora_acceso_id'), table_name='bitacora_acceso')
    op.drop_table('bitacora_acceso')
