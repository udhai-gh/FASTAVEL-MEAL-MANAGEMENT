"""unify_user_auth_email_and_otp

Revision ID: 6c7491dfda82
Revises: 3b1a49d015c6
Create Date: 2026-12-03 09:21:30.132437

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '6c7491dfda82'
down_revision: Union[str, Sequence[str], None] = '3b1a49d015c6'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade users, food_servers, and otp_verifications for unified multi-role auth + OTP."""
    with op.batch_alter_table('users', schema=None) as batch_op:
        batch_op.add_column(sa.Column('email', sa.String(length=255), nullable=True))
        batch_op.add_column(
            sa.Column('account_status', sa.String(length=20), nullable=False, server_default='ACTIVE')
        )
        batch_op.add_column(
            sa.Column('first_login_completed', sa.Boolean(), nullable=False, server_default=sa.text('0'))
        )

    with op.batch_alter_table('food_servers', schema=None) as batch_op:
        batch_op.add_column(sa.Column('email', sa.String(length=255), nullable=True))

    bind = op.get_bind()

    # Backfill student users from existing students table
    student_rows = bind.execute(
        sa.text("SELECT user_id, email, account_status, first_login_completed FROM students")
    ).fetchall()
    student_by_uid = {
        uid: (email, acc_status, flc) for uid, email, acc_status, flc in student_rows
    }

    user_rows = bind.execute(sa.text("SELECT id, username, role, is_active FROM users")).fetchall()
    used_emails: set[str] = set()
    for uid, username, role, is_active in user_rows:
        if uid in student_by_uid:
            email, acc_status, flc = student_by_uid[uid]
        else:
            clean_u = username.strip().lower()
            if '@' in clean_u:
                email = clean_u
            elif role == 'FOOD_SERVER':
                email = f"{clean_u}@server.fastavel.local"
            else:
                email = f"{clean_u}@admin.fastavel.local"
            acc_status = 'ACTIVE' if is_active else 'INACTIVE'
            flc = False

        if email in used_emails:
            local, _, domain = email.partition('@')
            email = f"{local}.{uid}@{domain or 'fastavel.local'}"
        used_emails.add(email)

        bind.execute(
            sa.text(
                "UPDATE users SET email = :email, account_status = :status, "
                "first_login_completed = :flc WHERE id = :uid"
            ),
            {"email": email, "status": acc_status, "flc": flc, "uid": uid},
        )

        if role == 'FOOD_SERVER':
            bind.execute(
                sa.text("UPDATE food_servers SET email = :email WHERE user_id = :uid"),
                {"email": email, "uid": uid},
            )

    with op.batch_alter_table('users', schema=None) as batch_op:
        batch_op.alter_column('email', existing_type=sa.String(length=255), nullable=False)
        batch_op.create_index(batch_op.f('ix_users_email'), ['email'], unique=True)

    with op.batch_alter_table('food_servers', schema=None) as batch_op:
        batch_op.alter_column('email', existing_type=sa.String(length=255), nullable=False)
        batch_op.create_index(batch_op.f('ix_food_servers_email'), ['email'], unique=True)

    with op.batch_alter_table('otp_verifications', schema=None) as batch_op:
        batch_op.add_column(sa.Column('user_id', sa.Integer(), nullable=True))
        batch_op.add_column(
            sa.Column('purpose', sa.String(length=24), nullable=False, server_default='LOGIN')
        )

    bind.execute(
        sa.text(
            "UPDATE otp_verifications "
            "SET user_id = (SELECT students.user_id FROM students WHERE students.id = otp_verifications.student_id) "
            "WHERE user_id IS NULL AND student_id IS NOT NULL"
        )
    )

    with op.batch_alter_table('otp_verifications', schema=None) as batch_op:
        batch_op.alter_column('user_id', existing_type=sa.Integer(), nullable=False)
        batch_op.alter_column('student_id', existing_type=sa.Integer(), nullable=True)
        batch_op.create_foreign_key(
            'fk_otp_verifications_user_id_users', 'users', ['user_id'], ['id'], ondelete='CASCADE'
        )
        batch_op.create_index(batch_op.f('ix_otp_verifications_user_id'), ['user_id'], unique=False)


def downgrade() -> None:
    """Downgrade schema."""
    with op.batch_alter_table('otp_verifications', schema=None) as batch_op:
        batch_op.drop_index(batch_op.f('ix_otp_verifications_user_id'))
        batch_op.drop_constraint('fk_otp_verifications_user_id_users', type_='foreignkey')
        batch_op.alter_column('student_id', existing_type=sa.Integer(), nullable=False)
        batch_op.drop_column('purpose')
        batch_op.drop_column('user_id')

    with op.batch_alter_table('food_servers', schema=None) as batch_op:
        batch_op.drop_index(batch_op.f('ix_food_servers_email'))
        batch_op.drop_column('email')

    with op.batch_alter_table('users', schema=None) as batch_op:
        batch_op.drop_index(batch_op.f('ix_users_email'))
        batch_op.drop_column('first_login_completed')
        batch_op.drop_column('account_status')
        batch_op.drop_column('email')
