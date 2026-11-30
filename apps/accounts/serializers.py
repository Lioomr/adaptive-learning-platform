from rest_framework import serializers


class StrictSerializer(serializers.Serializer):
    def to_internal_value(self, data):
        if isinstance(data, dict):
            unknown = set(data) - set(self.fields)
            if unknown:
                raise serializers.ValidationError({key: ["Unknown field."] for key in sorted(unknown)}, code="unknown")
        return super().to_internal_value(data)


class LoginRequest(StrictSerializer):
    email = serializers.EmailField(max_length=254)
    password = serializers.CharField(trim_whitespace=False, write_only=True)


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
