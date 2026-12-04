import uuid

from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand, CommandError
from django.core.management.password_validation import validate_password
from django.db import transaction


class Command(BaseCommand):
    help = "Create the initial Notch administrator account."

    def add_arguments(self, parser):
        parser.add_argument("--email", required=True, help="Administrator login email.")
        parser.add_argument("--password", help="Temporary password. If omitted, Django prompts securely.")

    @transaction.atomic
    def handle(self, *args, **options):
        User = get_user_model()
        email = options["email"].strip().casefold()
        password = options["password"]
        if not password:
            from django.contrib.auth.password_validation import get_password_validators
            from django.contrib.auth.hashers import make_password
            from getpass import getpass

            password = getpass("Temporary admin password: ")
            confirmation = getpass("Confirm password: ")
            if password != confirmation:
                raise CommandError("Passwords do not match.")
        if User.objects.filter(university_email__iexact=email).exists():
            raise CommandError("An account with this email already exists.")
        user = User(
            university_email=email,
            ref_user_id=f"admin:{uuid.uuid4()}",
            is_staff=True,
            is_superuser=True,
            is_active=True,
        )
        validate_password(password, user)
        user.set_password(password)
        user.full_clean()
        user.save()
        self.stdout.write(self.style.SUCCESS(f"Administrator created. Username: {email}"))
        self.stdout.write("Store the password securely; it is not displayed or saved in source control.")
