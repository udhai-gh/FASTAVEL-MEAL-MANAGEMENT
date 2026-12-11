"""add profile_photo_url to students

Revision ID: f2b8d10e4c21
Revises: e1a4c92d8f11
Create Date: 2026-12-11 14:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = "f2b8d10e4c21"
down_revision: Union[str, Sequence[str], None] = "e1a4c92d8f11"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("students", sa.Column("profile_photo_url", sa.Text(), nullable=True))


def downgrade() -> None:
    op.drop_column("students", "profile_photo_url")
