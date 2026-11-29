"""Último estado meteorológico de Bilbao."""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB

revision = "0003"
down_revision = "0002"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "weather_state",
        sa.Column("id", sa.Integer, primary_key=True, autoincrement=False),
        sa.Column("forecast", JSONB),
        sa.Column("fetched_at", sa.DateTime(timezone=True)),
        sa.Column("source_url", sa.Text),
        sa.Column("last_attempt_at", sa.DateTime(timezone=True)),
        sa.Column("last_error", sa.Text),
        sa.CheckConstraint("id = 1", name="single_weather_state"),
    )
    op.execute("INSERT INTO weather_state (id) VALUES (1)")


def downgrade():
    op.drop_table("weather_state")
