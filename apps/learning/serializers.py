from rest_framework import serializers

from apps.accounts.errors import ForbiddenField
from apps.accounts.serializers import StrictSerializer


class LearningRequest(StrictSerializer):
    def to_internal_value(self, data):
        stack = [data]
        while stack:
            value = stack.pop()
            if isinstance(value, dict):
                if any(key.replace("_", "").casefold() == "explanation" for key in value):
                    raise ForbiddenField({"explanation": ["Forbidden field."]}, code="forbidden")
                stack.extend(value.values())
            elif isinstance(value, list):
                stack.extend(value)
        return super().to_internal_value(data)


class PracticeRequest(LearningRequest):
    objective_id = serializers.CharField(max_length=160, required=False)
    kind = serializers.ChoiceField(choices=["choice", "transfer", "critique"], required=False)


class HintRequest(LearningRequest):
    delivery_id = serializers.UUIDField()
    client_sequence = serializers.IntegerField(min_value=0)


class AttemptRequest(HintRequest):
    selected_option_id = serializers.RegexField(r"^[a-z][a-z0-9_]{0,15}$", required=False)
    unknown = serializers.BooleanField(required=False, default=False)
    context = serializers.ChoiceField(choices=["practice", "diagnostic", "mock", "review", "lecture_check", "posttest"], required=False, default="practice")

    def to_internal_value(self, data):
        if isinstance(data, dict):
            unknown = set(data) - set(self.fields)
            if unknown:
                raise ForbiddenField({key: ["Forbidden field."] for key in sorted(unknown)}, code="forbidden")
        return super().to_internal_value(data)

    def validate(self, data):
        if bool(data.get("selected_option_id")) == data["unknown"]:
            raise serializers.ValidationError("Choose an option or mark unknown.")
        return data
