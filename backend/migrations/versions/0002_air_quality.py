"""Último estado de calidad del aire en Bilbao."""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB

revision = "0002"
down_revision = "0001"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "air_quality_state",
        sa.Column("id", sa.Integer, primary_key=True),
        sa.Column("stations", JSONB),
        sa.Column("fetched_at", sa.DateTime(timezone=True)),
        sa.Column("last_attempt_at", sa.DateTime(timezone=True)),
        sa.Column("last_error", sa.Text),
        sa.CheckConstraint("id = 1", name="single_air_quality_state"),
    )
    op.execute("INSERT INTO air_quality_state (id) VALUES (1)")


def downgrade():
    op.drop_table("air_quality_state")
