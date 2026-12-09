"""add special_dish fields to weekly_menu_entries and meal_tokens

Revision ID: d8f3b21a9c04
Revises: c7e2a91b4d08
Create Date: 2026-12-09 14:32:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "d8f3b21a9c04"
down_revision: Union[str, None] = "c7e2a91b4d08"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)

    weekly_cols = {c["name"] for c in inspector.get_columns("weekly_menu_entries")}
    if "special_dish" not in weekly_cols:
        op.add_column("weekly_menu_entries", sa.Column("special_dish", sa.Text(), nullable=False, server_default=""))
    if "special_dish_available" not in weekly_cols:
        op.add_column(
            "weekly_menu_entries",
            sa.Column("special_dish_available", sa.Boolean(), nullable=False, server_default=sa.false()),
        )

    token_cols = {c["name"] for c in inspector.get_columns("meal_tokens")}
    if "special_dish_name" not in token_cols:
        op.add_column("meal_tokens", sa.Column("special_dish_name", sa.String(length=255), nullable=True))


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)

    token_cols = {c["name"] for c in inspector.get_columns("meal_tokens")}
    if "special_dish_name" in token_cols:
        op.drop_column("meal_tokens", "special_dish_name")

    weekly_cols = {c["name"] for c in inspector.get_columns("weekly_menu_entries")}
    if "special_dish_available" in weekly_cols:
        op.drop_column("weekly_menu_entries", "special_dish_available")
    if "special_dish" in weekly_cols:
        op.drop_column("weekly_menu_entries", "special_dish")
