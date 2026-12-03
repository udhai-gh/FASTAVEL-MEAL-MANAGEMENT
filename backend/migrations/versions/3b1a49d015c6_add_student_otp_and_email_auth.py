"""add_student_otp_and_email_auth

Revision ID: 3b1a49d015c6
Revises: a1fe4676065c
Create Date: 2026-12-03 08:43:22.277792

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '3b1a49d015c6'
down_revision: Union[str, Sequence[str], None] = 'a1fe4676065c'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema with safe backfill for existing student rows."""
    op.create_table(
        'otp_verifications',
        sa.Column('otp_id', sa.Integer(), nullable=False),
        sa.Column('student_id', sa.Integer(), nullable=False),
        sa.Column('otp_hash', sa.String(length=128), nullable=False),
        sa.Column('expires_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('attempts', sa.Integer(), nullable=False),
        sa.Column('verified', sa.Boolean(), nullable=False),
        sa.Column('invalidated', sa.Boolean(), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(['student_id'], ['students.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('otp_id'),
    )
    with op.batch_alter_table('otp_verifications', schema=None) as batch_op:
        batch_op.create_index(batch_op.f('ix_otp_verifications_otp_id'), ['otp_id'], unique=False)
        batch_op.create_index(batch_op.f('ix_otp_verifications_student_id'), ['student_id'], unique=False)

    with op.batch_alter_table('students', schema=None) as batch_op:
        batch_op.add_column(sa.Column('email', sa.String(length=255), nullable=True))
        batch_op.add_column(sa.Column('password_hash', sa.String(length=255), nullable=True))
        batch_op.add_column(
            sa.Column('first_login_completed', sa.Boolean(), nullable=False, server_default=sa.text('0'))
        )
        batch_op.add_column(
            sa.Column('account_status', sa.String(length=20), nullable=False, server_default='ACTIVE')
        )

    bind = op.get_bind()
    rows = bind.execute(
        sa.text(
            "SELECT s.id, s.student_id, s.is_active, u.password_hash "
            "FROM students s JOIN users u ON u.id = s.user_id"
        )
    ).fetchall()
    for row in rows:
        sid_pk, student_code, is_active, pw_hash = row
        bind.execute(
            sa.text(
                "UPDATE students SET email = :email, password_hash = :pw, "
                "account_status = :status, first_login_completed = :flc WHERE id = :id"
            ),
            {
                "email": f"{student_code.strip().lower()}@student.fastavel.local",
                "pw": pw_hash,
                "status": "ACTIVE" if is_active else "INACTIVE",
                "flc": False,
                "id": sid_pk,
            },
        )

    with op.batch_alter_table('students', schema=None) as batch_op:
        batch_op.alter_column('email', existing_type=sa.String(length=255), nullable=False)
        batch_op.alter_column('password_hash', existing_type=sa.String(length=255), nullable=False)
        batch_op.create_index(batch_op.f('ix_students_email'), ['email'], unique=True)


def downgrade() -> None:
    """Downgrade schema."""
    with op.batch_alter_table('students', schema=None) as batch_op:
        batch_op.drop_index(batch_op.f('ix_students_email'))
        batch_op.drop_column('account_status')
        batch_op.drop_column('first_login_completed')
        batch_op.drop_column('password_hash')
        batch_op.drop_column('email')

    with op.batch_alter_table('otp_verifications', schema=None) as batch_op:
        batch_op.drop_index(batch_op.f('ix_otp_verifications_student_id'))
        batch_op.drop_index(batch_op.f('ix_otp_verifications_otp_id'))

    op.drop_table('otp_verifications')
