import smtplib
import ssl
from email.message import EmailMessage

from app.core.config import settings


class EmailDeliveryError(Exception):
    """Raised when an OTP verification email cannot be sent."""


class EmailService:
    @staticmethod
    def send_otp_email(recipient_email: str, otp: str) -> None:
        """
        Send a 6-digit login verification OTP via SMTP using environment configuration.
        Never logs or exposes the OTP value.
        """
        host = settings.SMTP_HOST.strip()
        username = settings.SMTP_USERNAME.strip()
        password = settings.SMTP_PASSWORD
        from_email = (settings.SMTP_FROM_EMAIL or username).strip()

        if not host or not from_email:
            raise EmailDeliveryError(
                "Email delivery failure: SMTP server is not configured. Contact the administrator."
            )

        msg = EmailMessage()
        msg["Subject"] = "Fastavel Meal Management - Login Verification"
        msg["From"] = f"{settings.SMTP_FROM_NAME} <{from_email}>"
        msg["To"] = recipient_email
        msg.set_content(
            f"Your login verification OTP is: {otp}\n\n"
            f"This OTP is valid for {settings.OTP_EXPIRY_MINUTES} minutes. Do not share it with anyone.\n"
        )

        try:
            context = ssl.create_default_context()
            if settings.SMTP_PORT == 465 and not settings.SMTP_USE_TLS:
                with smtplib.SMTP_SSL(host, settings.SMTP_PORT, timeout=15, context=context) as server:
                    if username and password:
                        server.login(username, password)
                    server.send_message(msg)
            else:
                with smtplib.SMTP(host, settings.SMTP_PORT, timeout=15) as server:
                    server.ehlo()
                    if settings.SMTP_USE_TLS:
                        server.starttls(context=context)
                        server.ehlo()
                    if username and password:
                        server.login(username, password)
                    server.send_message(msg)
        except Exception as exc:
            raise EmailDeliveryError(
                "Email delivery failure: Unable to send login verification OTP."
            ) from exc
