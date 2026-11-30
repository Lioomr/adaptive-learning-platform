from rest_framework.exceptions import APIException


class ForbiddenField(APIException):
    status_code = 400
    default_code = "forbidden_field"
