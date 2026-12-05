"""Punto de referencia de la zona (plaza) para centrar el mapa.

Agrega centro_lat/centro_lng a zonas: el punto al que el mapa va cuando se
abre una zona que todavía no tiene infraestructura dibujada, para que no salte
a otro lado. Es aparte de lat/lng, que marca el servidor de fibra.

No destructiva: columnas nuevas y opcionales (NULL). Las zonas existentes
quedan sin punto de referencia hasta que el admin lo ponga.
"""
from alembic import op
import sqlalchemy as sa


revision = 'c3f7a1e9b2d4'
down_revision = 'b2d4f6a8c0e1'
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table('zonas') as batch_op:
        batch_op.add_column(sa.Column('centro_lat', sa.Float(), nullable=True))
        batch_op.add_column(sa.Column('centro_lng', sa.Float(), nullable=True))


def downgrade() -> None:
    with op.batch_alter_table('zonas') as batch_op:
        batch_op.drop_column('centro_lng')
        batch_op.drop_column('centro_lat')
