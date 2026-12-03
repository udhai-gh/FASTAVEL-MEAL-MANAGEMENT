"""format_student_emails_kce

Revision ID: 989abe2cafa0
Revises: 6c7491dfda82
Create Date: 2026-12-03 09:50:15.350941

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '989abe2cafa0'
down_revision: Union[str, Sequence[str], None] = '6c7491dfda82'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Update existing student emails to studentID@kce.ac.in after duplicate checks."""
    bind = op.get_bind()

    non_student_emails = {
        row[1]: row[0]
        for row in bind.execute(
            sa.text("SELECT id, LOWER(email) FROM users WHERE role != 'STUDENT'")
        ).fetchall()
        if row[1]
    }

    student_rows = bind.execute(
        sa.text("SELECT id, user_id, student_id, email FROM students ORDER BY id ASC")
    ).fetchall()

    seen_student_emails: dict[str, int] = {}
    planned_updates: list[tuple[int, int, str]] = []

    for st_id, user_id, student_code, _current_email in student_rows:
        target_email = f"{student_code.strip()}@kce.ac.in"
        lower_target = target_email.lower()

        if lower_target in non_student_emails or lower_target in seen_student_emails:
            raise RuntimeError(
                f"Duplicate email collision detected for '{target_email}' while updating student id={st_id}."
            )

        seen_student_emails[lower_target] = st_id
        planned_updates.append((st_id, user_id, target_email))

    for st_id, user_id, target_email in planned_updates:
        bind.execute(
            sa.text("UPDATE students SET email = :email WHERE id = :st_id"),
            {"email": target_email, "st_id": st_id},
        )
        bind.execute(
            sa.text("UPDATE users SET email = :email WHERE id = :uid"),
            {"email": target_email, "uid": user_id},
        )


def downgrade() -> None:
    """No-op downgrade: previous placeholder/custom student emails are not retained."""
    pass
