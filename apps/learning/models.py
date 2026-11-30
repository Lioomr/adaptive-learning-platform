import uuid

from django.db import models
from django.utils import timezone


class LearningSession(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    learner = models.ForeignKey("accounts.Learner", on_delete=models.PROTECT)
    course_id = models.CharField(max_length=160)
    started_at = models.DateTimeField(default=timezone.now)
    ended_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "nb_learning_session"


class Delivery(models.Model):
    delivery_id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    learner = models.ForeignKey("accounts.Learner", on_delete=models.PROTECT)
    item_id = models.CharField(max_length=160)
    family_id = models.CharField(max_length=160, null=True, blank=True)
    objective_id = models.CharField(max_length=160)
    difficulty = models.CharField(max_length=16)
    context = models.CharField(max_length=32)
    assisted = models.BooleanField(default=False)
    hints_used = models.PositiveIntegerField(default=0)
    issued_at = models.DateTimeField(default=timezone.now)

    class Meta:
        db_table = "nb_delivery"


class AppendOnlyQuerySet(models.QuerySet):
    def update(self, **kwargs):
        raise TypeError("Mastery snapshots are append-only.")

    def delete(self):
        raise TypeError("Mastery snapshots are append-only.")

    def bulk_update(self, *args, **kwargs):
        raise TypeError("Mastery snapshots are append-only.")


class MasterySnapshot(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    learner = models.ForeignKey("accounts.Learner", on_delete=models.PROTECT)
    course_id = models.CharField(max_length=160)
    objective_id = models.CharField(max_length=160)
    mastery = models.FloatField()
    model_name = models.CharField(max_length=32, default="bkt")
    model_version = models.CharField(max_length=32)
    computed_at = models.DateTimeField(default=timezone.now)
    based_on_event_id = models.UUIDField()

    objects = AppendOnlyQuerySet.as_manager()

    def save(self, *args, **kwargs):
        if not self._state.adding:
            raise TypeError("Mastery snapshots are append-only.")
        return super().save(*args, **kwargs)

    def delete(self, *args, **kwargs):
        raise TypeError("Mastery snapshots are append-only.")

    class Meta:
        db_table = "nb_mastery_snapshot"
        constraints = [models.CheckConstraint(condition=models.Q(mastery__gte=0, mastery__lte=1), name="nb_mastery_range")]
