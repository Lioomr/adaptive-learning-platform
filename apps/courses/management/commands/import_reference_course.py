"""Management command: import_reference_course CET351 (D6, D18, D23, CEO ruling 2)."""

from pathlib import Path

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError

from apps.core.middleware import tenant_context
from apps.courses.reference_loader import load_reference_course_seed
from apps.reference.records import RecordRepository


class Command(BaseCommand):
    help = "Import reference course content (CET351 and its objectives) into the shared DB."

    def add_arguments(self, parser) -> None:
        parser.add_argument("course_code", type=str, help="Reference course code (e.g. CET351)")

    def handle(self, *args, **options) -> None:
        course_code: str = options["course_code"]
        try:
            seed = load_reference_course_seed(course_code, Path(settings.BASE_DIR))
        except ValueError as exc:
            raise CommandError(str(exc)) from exc

        with tenant_context():
            repo = RecordRepository()
            existing_course = repo.get_course(seed.course_id)
            if existing_course is None:
                repo.create_course(seed.course_id, seed.course_data)
                course_status = "created (unplaced, majorId=None)"
            else:
                course_status = "already present (unchanged)"

            existing_obj_ids = {r.id for r in repo.list_objectives(seed.course_id)}
            created_objectives = 0
            reused_objectives = 0
            for record_id, payload in seed.objectives:
                if record_id in existing_obj_ids:
                    reused_objectives += 1
                else:
                    repo.create_objective(seed.course_id, record_id, payload)
                    created_objectives += 1

        self.stdout.write(
            f"Imported reference course {seed.course_id}: course={course_status}, "
            f"objectives_created={created_objectives}, objectives_existing={reused_objectives}."
        )
        self.stdout.write(
            "Skipped Faculty/Major/study map: none defined in reference/tilwa (D6: no invented data)."
        )
        for group in seed.skipped:
            joined = ", ".join(group.identifiers)
            self.stdout.write(
                f"Skipped {group.category} ({len(group.identifiers)}: {joined}) — {group.reason}"
            )
