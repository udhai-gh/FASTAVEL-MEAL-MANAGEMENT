"""add regular_dish, veg_special_dish, and non_veg_special_dish to weekly_menu_entries

Revision ID: e1a4c92d8f11
Revises: d8f3b21a9c04
Create Date: 2026-12-09 17:50:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = "e1a4c92d8f11"
down_revision: Union[str, Sequence[str], None] = "d8f3b21a9c04"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "weekly_menu_entries",
        sa.Column("regular_dish", sa.Text(), nullable=False, server_default=""),
    )
    op.add_column(
        "weekly_menu_entries",
        sa.Column("veg_special_dish", sa.Text(), nullable=False, server_default=""),
    )
    op.add_column(
        "weekly_menu_entries",
        sa.Column("non_veg_special_dish", sa.Text(), nullable=False, server_default=""),
    )
    # Backfill regular_dish from existing veg_dish/non_veg_dish if present
    op.execute(
        """
        UPDATE weekly_menu_entries
        SET regular_dish = CASE
            WHEN TRIM(COALESCE(veg_dish, '')) != '' THEN veg_dish
            ELSE COALESCE(non_veg_dish, '')
        END
        WHERE TRIM(COALESCE(regular_dish, '')) = ''
        """
    )
    # Backfill special dishes from legacy special_dish when marked available
    op.execute(
        """
        UPDATE weekly_menu_entries
        SET veg_special_dish = special_dish,
            non_veg_special_dish = special_dish
        WHERE special_dish_available = 1
          AND TRIM(COALESCE(special_dish, '')) != ''
          AND TRIM(COALESCE(veg_special_dish, '')) = ''
          AND TRIM(COALESCE(non_veg_special_dish, '')) = ''
        """
    )


def downgrade() -> None:
    op.drop_column("weekly_menu_entries", "non_veg_special_dish")
    op.drop_column("weekly_menu_entries", "veg_special_dish")
    op.drop_column("weekly_menu_entries", "regular_dish")
