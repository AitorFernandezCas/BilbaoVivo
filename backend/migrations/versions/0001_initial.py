"""Último estado del tráfico y metadatos de ingestión."""
from alembic import op
import sqlalchemy as sa
from geoalchemy2 import Geometry

revision = "0001"
down_revision = None
branch_labels = None
depends_on = None


def upgrade():
    op.execute("CREATE EXTENSION IF NOT EXISTS postgis")
    op.create_table(
        "traffic_sections",
        sa.Column("section_id", sa.String(80), primary_key=True),
        sa.Column("geometry", Geometry("GEOMETRY", srid=4326, spatial_index=False), nullable=False),
        sa.Column("occupancy", sa.Float), sa.Column("intensity", sa.Float), sa.Column("speed", sa.Float),
        sa.Column("observed_at", sa.DateTime(timezone=True)),
    )
    op.create_index("idx_traffic_sections_geometry", "traffic_sections", ["geometry"], postgresql_using="gist")
    op.create_table(
        "traffic_state", sa.Column("id", sa.Integer, primary_key=True),
        sa.Column("fetched_at", sa.DateTime(timezone=True)), sa.Column("source_url", sa.Text),
        sa.Column("last_attempt_at", sa.DateTime(timezone=True)), sa.Column("last_error", sa.Text),
        sa.CheckConstraint("id = 1", name="single_traffic_state"),
    )
    op.execute("INSERT INTO traffic_state (id) VALUES (1)")


def downgrade():
    op.drop_table("traffic_sections")
    op.drop_table("traffic_state")
