"""Read the five-character code on BUFFALO's tracking form; the carrier checks the answer."""
import base64
import io
import json
import re
import sys

import onnxruntime

_session = onnxruntime.InferenceSession


def limited_session(*args, **kwargs):
    options = kwargs.get("sess_options") or onnxruntime.SessionOptions()
    options.intra_op_num_threads = 1
    options.inter_op_num_threads = 1
    kwargs["sess_options"] = options
    return _session(*args, **kwargs)


onnxruntime.InferenceSession = limited_session

import ddddocr
from PIL import Image


def read_code(encoded):
    raw = base64.b64decode(encoded, validate=True)
    image = Image.open(io.BytesIO(raw))
    if image.format != "PNG" or not (0 < image.width <= 400 and 0 < image.height <= 200):
        raise ValueError("Unexpected image")
    answer = ddddocr.DdddOcr(show_ad=False).classification(raw)
    # The form takes the code in any case; a shorter or longer read asks for a new image.
    return answer.lower() if isinstance(answer, str) and re.fullmatch(r"[A-Za-z0-9]{5}", answer) else None


try:
    data = sys.stdin.buffer.read(200_001)
    if len(data) > 200_000:
        raise ValueError("Image too large")
    print(json.dumps(read_code(json.loads(data))))
except Exception:
    print("null")
