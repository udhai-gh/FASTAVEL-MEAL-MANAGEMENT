"""lowercase_kce_student_emails

Revision ID: 440630a71f1c
Revises: 989abe2cafa0
Create Date: 2026-12-03 10:09:36.172785

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '440630a71f1c'
down_revision: Union[str, Sequence[str], None] = '989abe2cafa0'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Update all student and student-user emails to lowercase studentid@kce.ac.in."""
    bind = op.get_bind()

    non_student_emails = {
        row[1]: row[0]
        for row in bind.execute(
            sa.text("SELECT id, LOWER(email) FROM users WHERE role != 'STUDENT'")
        ).fetchall()
        if row[1]
    }

    student_rows = bind.execute(
        sa.text("SELECT id, user_id, student_id FROM students ORDER BY id ASC")
    ).fetchall()

    seen: set[str] = set()
    planned: list[tuple[int, int, str]] = []
    for st_id, user_id, student_code in student_rows:
        target_email = f"{student_code.strip().lower()}@kce.ac.in"
        if target_email in non_student_emails or target_email in seen:
            raise RuntimeError(
                f"Duplicate email collision detected for '{target_email}' on student id={st_id}."
            )
        seen.add(target_email)
        planned.append((st_id, user_id, target_email))

    for st_id, user_id, target_email in planned:
        bind.execute(
            sa.text("UPDATE students SET email = :email WHERE id = :st_id"),
            {"email": target_email, "st_id": st_id},
        )
        bind.execute(
            sa.text("UPDATE users SET email = :email WHERE id = :uid"),
            {"email": target_email, "uid": user_id},
        )


def downgrade() -> None:
    """No-op downgrade."""
    pass
