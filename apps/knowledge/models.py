from django.db import models
from django.db.models.functions import Now

from apps.reference.managers import TenantManager


class ConceptEvaluation(models.Model):
    """Confidence scoring and publication decisions for one immutable extraction revision."""

    pk = models.CompositePrimaryKey("tenant_id", "course_id", "proposal_id")
    tenant_id = models.TextField()
    course_id = models.TextField()
    proposal_id = models.TextField()
    owner_id = models.TextField()
    status = models.TextField(default="queued", db_default="queued")
    results = models.JSONField(default=dict, db_default={})
    decisions = models.JSONField(default=dict, db_default={})
    published_ids = models.JSONField(default=list, db_default=[])
    error_code = models.TextField(null=True)
    created_at = models.DateTimeField(db_default=Now())
    updated_at = models.DateTimeField(db_default=Now())

    objects = TenantManager()

    class Meta:
        db_table = "nb_concept_evaluation"
        base_manager_name = "objects"
        indexes = [models.Index(fields=["tenant_id", "status", "created_at"], name="nb_concept_score_queue")]
