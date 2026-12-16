"""Persist personal item sorting preferences."""

from importlib import import_module

from alembic import op
import sqlalchemy as sa

revision = "d3e4f5a6b7c8"
down_revision = "c2d3e4f5a6b7"
branch_labels = None
depends_on = None


def upgrade() -> None:
    create_or_verify = import_module(
        "migrations.versions.ba1c2d3e4f5a_generic_filters_scheduled_triggers"
    )._create_or_verify_table
    create_or_verify(
        "user_sort_preferences",
        sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("priority_order", sa.String(4), nullable=False, server_default="desc"),
    )
    create_or_verify(
        "container_sort_preferences",
        sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("inventory_id", sa.Integer(), sa.ForeignKey("inventories.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("criteria", sa.JSON(), nullable=False),
    )


def downgrade() -> None:
    op.drop_table("container_sort_preferences")
    op.drop_table("user_sort_preferences")
