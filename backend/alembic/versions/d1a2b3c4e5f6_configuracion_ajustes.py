"""Tabla configuracion (ajustes clave->valor editables desde el panel).

Guarda el texto de "Formas de pago" que sale en los mensajes de WhatsApp, para
que el admin lo edite desde el panel sin tocar codigo. Antes ese dato vivia en
el .env.

No destructiva: crea una tabla nueva. Nada de lo existente se toca, y mientras
la tabla este vacia los mensajes se arman como antes (con el numero de la
empresa), asi que desplegar esto no cambia nada hasta que alguien guarde el
texto.
"""
from alembic import op
import sqlalchemy as sa


revision = 'd1a2b3c4e5f6'
down_revision = 'c3f7a1e9b2d4'
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        'configuracion',
        sa.Column('clave', sa.String(length=50), nullable=False),
        sa.Column('valor', sa.Text(), nullable=True),
        sa.PrimaryKeyConstraint('clave'),
    )


def downgrade() -> None:
    op.drop_table('configuracion')
