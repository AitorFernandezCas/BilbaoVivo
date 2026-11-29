"""Última lectura de cada sonómetro de la red de Bilbao."""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB

revision = "0006"
down_revision = "0005"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "noise_state",
        sa.Column("id", sa.Integer, primary_key=True, autoincrement=False),
        sa.Column("stations", JSONB),
        sa.Column("fetched_at", sa.DateTime(timezone=True)),
        sa.Column("source_url", sa.Text),
        sa.Column("last_attempt_at", sa.DateTime(timezone=True)),
        sa.Column("last_error", sa.Text),
        sa.CheckConstraint("id = 1", name="single_noise_state"),
    )
    op.execute("INSERT INTO noise_state (id) VALUES (1)")


def downgrade():
    op.drop_table("noise_state")
