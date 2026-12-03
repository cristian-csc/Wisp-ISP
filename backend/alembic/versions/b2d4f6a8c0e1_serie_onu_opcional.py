"""Serie GPON de la ONU opcional (equipo migrado que solo trae MAC).

El equipo de un cliente migrado se identifica desde el MikroTik por su MAC; la
serie GPON está en la etiqueta física y la lee el técnico en campo, así que en
la oficina no siempre se tiene. Se relaja numero_serie a NULL para poder dar de
alta el equipo solo con la MAC y completar la serie después.

No destructiva: las filas existentes ya tienen serie; solo se permite que las
nuevas entren sin ella. El índice único se conserva —en PostgreSQL y en SQLite
los NULL no chocan entre sí—.
"""
from alembic import op
import sqlalchemy as sa


revision = 'b2d4f6a8c0e1'
down_revision = 'd4f8b2c60e13'
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table('onus') as batch_op:
        batch_op.alter_column('numero_serie', existing_type=sa.String(length=100), nullable=True)


def downgrade() -> None:
    with op.batch_alter_table('onus') as batch_op:
        batch_op.alter_column('numero_serie', existing_type=sa.String(length=100), nullable=False)
