"""add date_meal_menus and meal_tokens.raw_token

Revision ID: c7e2a91b4d08
Revises: 440630a71f1c
Create Date: 2026-12-09 10:15:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "c7e2a91b4d08"
down_revision: Union[str, None] = "440630a71f1c"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)

    if "date_meal_menus" not in inspector.get_table_names():
        op.create_table(
            "date_meal_menus",
            sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
            sa.Column("meal_date", sa.Date(), nullable=False),
            sa.Column("meal_type", sa.String(length=20), nullable=False),
            sa.Column("veg_dish", sa.Text(), nullable=False, server_default=""),
            sa.Column("non_veg_dish", sa.Text(), nullable=False, server_default=""),
            sa.Column("description", sa.Text(), nullable=False, server_default=""),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
            sa.UniqueConstraint("meal_date", "meal_type", name="uq_date_meal_menu"),
        )
        op.create_index("ix_date_meal_menus_meal_date", "date_meal_menus", ["meal_date"])
        op.create_index("ix_date_meal_menus_meal_type", "date_meal_menus", ["meal_type"])

    token_cols = {c["name"] for c in inspector.get_columns("meal_tokens")}
    if "raw_token" not in token_cols:
        op.add_column("meal_tokens", sa.Column("raw_token", sa.String(length=128), nullable=True))


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    token_cols = {c["name"] for c in inspector.get_columns("meal_tokens")}
    if "raw_token" in token_cols:
        op.drop_column("meal_tokens", "raw_token")
    if "date_meal_menus" in inspector.get_table_names():
        op.drop_index("ix_date_meal_menus_meal_type", table_name="date_meal_menus")
        op.drop_index("ix_date_meal_menus_meal_date", table_name="date_meal_menus")
        op.drop_table("date_meal_menus")
