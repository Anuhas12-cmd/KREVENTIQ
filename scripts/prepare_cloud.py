"""Convert only the deployment copies to dynamic int8 for a small CPU host."""
from pathlib import Path
from onnxruntime.quantization import QuantType, quantize_dynamic

if __name__ == "__main__":
    import os
    if os.getenv("KREVENTIQ_IMAGE_BUILD") != "1":
        raise SystemExit("Run inside the Docker build only.")
    for name in ("model", "reranker"):
        path = Path(".models") / (name + ".onnx")
        output = path.with_suffix(".int8.onnx")
        quantize_dynamic(str(path), str(output), weight_type=QuantType.QInt8)
        output.replace(path)
