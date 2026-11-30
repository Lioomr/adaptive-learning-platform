import codecs
from io import BytesIO

from django.conf import settings
from rest_framework.exceptions import ParseError
from rest_framework.parsers import JSONParser

MAX_JSON_DEPTH = 32


class BoundedJSONParser(JSONParser):
    """Bound container depth before decoding can build a hostile nested object."""

    def parse(self, stream, media_type=None, parser_context=None):
        context = dict(parser_context or {})
        encoding = context.get("encoding") or settings.DEFAULT_CHARSET
        context["encoding"] = encoding
        try:
            decoder = codecs.getincrementaldecoder(encoding)()
        except (LookupError, TypeError):
            raise ParseError("Unsupported JSON encoding.") from None
        chunks = []
        depth = 0
        in_string = False
        escaped = False
        while True:
            chunk = stream.read(8192)
            try:
                text = decoder.decode(chunk, final=not chunk)
            except UnicodeError:
                raise ParseError("Invalid JSON encoding.") from None
            for value in text:
                if in_string:
                    if escaped:
                        escaped = False
                    elif value == "\\":
                        escaped = True
                    elif value == '"':
                        in_string = False
                elif value == '"':
                    in_string = True
                elif value in ("{", "["):
                    depth += 1
                    if depth > MAX_JSON_DEPTH:
                        raise ParseError("JSON nesting exceeds the maximum depth of 32.")
                elif value in ("}", "]"):
                    depth -= 1
                    if depth < 0:
                        raise ParseError("Unbalanced JSON containers.")
            if not chunk:
                break
            chunks.append(chunk)
        return super().parse(BytesIO(b"".join(chunks)), media_type, context)
