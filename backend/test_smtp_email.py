#!/usr/bin/env python3
"""
Simple SMTP test helper for Laravel-style .env mail settings.

Examples:
  python3 test_smtp_email.py --to you@example.com
  python3 test_smtp_email.py --env-file .env --to you@example.com --debug
  python3 test_smtp_email.py --host 127.0.0.1 --port 25 --from alerts@example.com --to you@example.com
"""

from __future__ import annotations

import argparse
import os
import re
import smtplib
import socket
import sys
from email.message import EmailMessage
from pathlib import Path
from typing import Dict, Optional


VAR_PATTERN = re.compile(r"\$\{([^}]+)\}")


def parse_env_file(path: Path) -> Dict[str, str]:
    values: Dict[str, str] = {}

    if not path.exists():
        raise FileNotFoundError(f"Env file not found: {path}")

    for raw_line in path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#"):
            continue

        if line.startswith("export "):
            line = line[len("export ") :].strip()

        if "=" not in line:
            continue

        key, raw_value = line.split("=", 1)
        key = key.strip()
        raw_value = raw_value.strip()

        if len(raw_value) >= 2 and raw_value[0] == raw_value[-1] and raw_value[0] in {'"', "'"}:
            value = raw_value[1:-1]
        else:
            value = raw_value

        value = VAR_PATTERN.sub(
            lambda match: values.get(match.group(1), os.environ.get(match.group(1), "")),
            value,
        )
        values[key] = value

    return values


def normalize_nullable(value: Optional[str]) -> Optional[str]:
    if value is None:
        return None

    normalized = value.strip()
    if normalized == "" or normalized.lower() == "null":
        return None

    return normalized


def bool_mask(value: Optional[str]) -> str:
    if not value:
        return "(empty)"
    return "*" * 8


def get_setting(args: argparse.Namespace, env_values: Dict[str, str], arg_name: str, env_name: str) -> Optional[str]:
    arg_value = getattr(args, arg_name)
    if arg_value is not None:
        return arg_value
    return env_values.get(env_name) or os.environ.get(env_name)


def create_message(
    from_address: str,
    from_name: Optional[str],
    to_address: str,
    subject: str,
    body: str,
) -> EmailMessage:
    message = EmailMessage()
    message["From"] = f"{from_name} <{from_address}>" if from_name else from_address
    message["To"] = to_address
    message["Subject"] = subject
    message.set_content(body)
    return message


def send_test_email(args: argparse.Namespace) -> int:
    env_values = parse_env_file(Path(args.env_file))

    app_name = get_setting(args, env_values, "app_name", "APP_NAME") or "Laravel SMTP Test"
    host = get_setting(args, env_values, "host", "MAIL_HOST") or "127.0.0.1"
    port_value = get_setting(args, env_values, "port", "MAIL_PORT") or "25"
    username = normalize_nullable(get_setting(args, env_values, "username", "MAIL_USERNAME"))
    password = normalize_nullable(get_setting(args, env_values, "password", "MAIL_PASSWORD"))
    scheme = normalize_nullable(get_setting(args, env_values, "scheme", "MAIL_SCHEME"))
    encryption = normalize_nullable(get_setting(args, env_values, "encryption", "MAIL_ENCRYPTION"))
    from_address = normalize_nullable(get_setting(args, env_values, "from_address", "MAIL_FROM_ADDRESS"))
    from_name = normalize_nullable(get_setting(args, env_values, "from_name", "MAIL_FROM_NAME")) or app_name

    transport = (scheme or encryption or "").strip().lower()

    if from_address is None:
        print("ERROR: MAIL_FROM_ADDRESS is not configured and --from was not provided.", file=sys.stderr)
        return 1

    if args.to is None:
        print("ERROR: --to is required.", file=sys.stderr)
        return 1

    try:
        port = int(port_value)
    except ValueError:
        print(f"ERROR: Invalid MAIL_PORT value: {port_value!r}", file=sys.stderr)
        return 1

    timeout = float(args.timeout)
    subject = args.subject or f"SMTP test from {app_name}"
    body = args.body or (
        "This is a direct SMTP test message.\n\n"
        f"App: {app_name}\n"
        f"Host: {host}\n"
        f"Port: {port}\n"
        f"Transport: {transport or 'plain'}\n"
    )

    print("Resolved SMTP configuration:")
    print(f"  APP_NAME:          {app_name}")
    print(f"  MAIL_HOST:         {host}")
    print(f"  MAIL_PORT:         {port}")
    print(f"  MAIL_SCHEME:       {scheme or '(empty)'}")
    print(f"  MAIL_ENCRYPTION:   {encryption or '(empty)'}")
    print(f"  MAIL_USERNAME:     {username or '(empty)'}")
    print(f"  MAIL_PASSWORD:     {bool_mask(password)}")
    print(f"  MAIL_FROM_ADDRESS: {from_address}")
    print(f"  MAIL_FROM_NAME:    {from_name}")
    print(f"  TO:                {args.to}")
    print("")

    message = create_message(
        from_address=from_address,
        from_name=from_name,
        to_address=args.to,
        subject=subject,
        body=body,
    )

    smtp_class = smtplib.SMTP_SSL if transport in {"ssl", "smtps"} else smtplib.SMTP

    try:
        print(f"Connecting to {host}:{port} ...")
        with smtp_class(host=host, port=port, timeout=timeout) as smtp:
            if args.debug:
                smtp.set_debuglevel(1)

            smtp.ehlo()

            if transport in {"tls", "starttls"}:
                print("Starting TLS ...")
                smtp.starttls()
                smtp.ehlo()

            if username and password:
                print(f"Authenticating as {username} ...")
                smtp.login(username, password)
            else:
                print("No SMTP authentication configured. Skipping login.")

            print("Sending message ...")
            smtp.send_message(message)

        print("SUCCESS: Test email accepted by SMTP server.")
        return 0
    except (smtplib.SMTPException, OSError, socket.error) as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        return 2


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description="Send a simple SMTP test email using Laravel-style env values.")
    parser.add_argument("--env-file", default=".env", help="Path to the env file to load. Default: .env")
    parser.add_argument("--to", help="Recipient email address for the test")
    parser.add_argument("--subject", help="Custom subject line")
    parser.add_argument("--body", help="Custom plain-text email body")
    parser.add_argument("--host", help="Override MAIL_HOST")
    parser.add_argument("--port", help="Override MAIL_PORT")
    parser.add_argument("--username", help="Override MAIL_USERNAME")
    parser.add_argument("--password", help="Override MAIL_PASSWORD")
    parser.add_argument("--scheme", help="Override MAIL_SCHEME")
    parser.add_argument("--encryption", help="Override MAIL_ENCRYPTION")
    parser.add_argument("--from-address", help="Override MAIL_FROM_ADDRESS")
    parser.add_argument("--from-name", help="Override MAIL_FROM_NAME")
    parser.add_argument("--app-name", help="Override APP_NAME")
    parser.add_argument("--timeout", default="10", help="Connection timeout in seconds. Default: 10")
    parser.add_argument("--debug", action="store_true", help="Enable SMTP protocol debug output")
    return parser


if __name__ == "__main__":
    parser = build_parser()
    raise SystemExit(send_test_email(parser.parse_args()))
