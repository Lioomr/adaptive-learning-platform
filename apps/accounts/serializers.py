from rest_framework import serializers
from rest_framework.exceptions import APIException


class ForbiddenField(APIException):
    status_code = 400
    default_code = "forbidden_field"


D9_KEYS = {
    "answer", "answertext", "explanationtext", "elapsedms", "elapsedtime", "duration", "durationms",
    "email", "universityemail", "name", "displayname", "displaynamear", "displaynameen",
    "firstname", "lastname", "password", "learnerid", "userid", "studentid",
}


def forbidden_keys(value, allowed=(), prefix=""):
    found = {}
    if isinstance(value, dict):
        for key, child in value.items():
            path = f"{prefix}.{key}" if prefix else key
            if key.replace("_", "").casefold() in D9_KEYS and key not in allowed:
                found[path] = ["Forbidden field."]
            found.update(forbidden_keys(child, prefix=path))
    elif isinstance(value, list):
        for index, child in enumerate(value):
            found.update(forbidden_keys(child, prefix=f"{prefix}.{index}"))
    return found


class StrictSerializer(serializers.Serializer):
    identity_fields = ()

    def to_internal_value(self, data):
        banned = forbidden_keys(data, allowed=self.identity_fields)
        if banned:
            raise ForbiddenField(banned, code="forbidden")
        if isinstance(data, dict):
            unknown = set(data) - set(self.fields)
            if unknown:
                raise serializers.ValidationError({key: ["Unknown field."] for key in sorted(unknown)}, code="unknown")
        return super().to_internal_value(data)


class LoginRequest(StrictSerializer):
    identity_fields = ("email", "password")
    email = serializers.EmailField(max_length=254)
    password = serializers.CharField(trim_whitespace=False, write_only=True, max_length=1024)


class PreferencesRequest(StrictSerializer):
    lesson_language = serializers.ChoiceField(choices=["ar", "en", "mixed"], required=False)
    presentation = serializers.ChoiceField(choices=["short", "detailed", "steps", "example"], required=False)
    ui_language = serializers.ChoiceField(choices=["ar", "en"], required=False)


class ConsentRequest(StrictSerializer):
    course_id = serializers.CharField(max_length=160)
    action = serializers.ChoiceField(choices=["accept", "withdraw"])
    form_version = serializers.CharField(max_length=160)


class EraseRequest(StrictSerializer):
    confirm = serializers.JSONField()

    def validate_confirm(self, value):
        if value is not True:
            raise serializers.ValidationError("Must be true.", code="invalid")
        return value
