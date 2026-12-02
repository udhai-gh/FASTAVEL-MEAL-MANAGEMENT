"""make_meal_collection_server_nullable

Revision ID: a1fe4676065c
Revises: f15700168538
Create Date: 2026-12-02 21:03:17.146555

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'a1fe4676065c'
down_revision: Union[str, Sequence[str], None] = 'f15700168538'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    fk_names = [
        fk["name"]
        for fk in inspector.get_foreign_keys("meal_collections")
        if fk.get("constrained_columns") == ["server_id"] and fk.get("name")
    ]

    with op.batch_alter_table('meal_collections', recreate='always') as batch_op:
        for fk_name in fk_names:
            batch_op.drop_constraint(fk_name, type_='foreignkey')
        batch_op.alter_column(
            'server_id',
            existing_type=sa.INTEGER(),
            nullable=True,
        )
        batch_op.create_foreign_key(
            'fk_meal_collections_server_id',
            'food_servers',
            ['server_id'],
            ['id'],
            ondelete='SET NULL',
        )


def downgrade() -> None:
    """Downgrade schema."""
    with op.batch_alter_table('meal_collections', recreate='always') as batch_op:
        batch_op.drop_constraint('fk_meal_collections_server_id', type_='foreignkey')
        batch_op.alter_column(
            'server_id',
            existing_type=sa.INTEGER(),
            nullable=False,
        )
        batch_op.create_foreign_key(
            'fk_meal_collections_server_id',
            'food_servers',
            ['server_id'],
            ['id'],
            ondelete='RESTRICT',
        )
