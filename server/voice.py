"""Optional loopback-only transcription service for MyChat voice notes."""
from pathlib import Path
from threading import Lock

import av
import numpy as np
import uvicorn
from faster_whisper import WhisperModel
from starlette.applications import Starlette
from starlette.concurrency import run_in_threadpool
from starlette.requests import Request
from starlette.responses import JSONResponse
from starlette.routing import Route

root = Path(__file__).resolve().parents[1] / ".local"
model = WhisperModel(str(root / "speech"), device="cpu", compute_type="int8",
                     cpu_threads=3, local_files_only=True)
busy = Lock()


def recognize(file):
    with busy:
        # Decode the browser container once, with a limit on decompressed audio.
        converter = av.AudioResampler(format="fltp", layout="mono", rate=16000)
        chunks = []
        size = 0
        with av.open(file, mode="r") as source:
            if not source.streams.audio:
                raise ValueError("Missing audio track")
            for frame in source.decode(audio=0):
                for out in converter.resample(frame):
                    size += out.samples
                    if size > 125 * 16000:
                        raise ValueError("Voice note too long")
                    chunks.append(out.to_ndarray().ravel())
            chunks.extend(out.to_ndarray().ravel() for out in converter.resample(None))
        if not chunks:
            return ""
        segments, _ = model.transcribe(np.concatenate(chunks), beam_size=1, vad_filter=True)
        return " ".join(segment.text.strip() for segment in segments).strip()


async def transcribe(request: Request):
    if request.headers.get("origin") or request.headers.get("host") != "127.0.0.1:8080":
        return JSONResponse({"error": "Local server requests only"}, status_code=403)
    size = request.headers.get("content-length", "")
    if not size.isdecimal() or not 0 < int(size) <= 11 * 1024 * 1024:
        return JSONResponse({"error": "Invalid file size"}, status_code=413)
    async with request.form(max_files=1, max_fields=1) as form:
        clip = form.get("file")
        if getattr(clip, "content_type", "") not in ("audio/webm", "audio/mp4"):
            return JSONResponse({"error": "Unsupported recording"}, status_code=415)
        try:
            text = await run_in_threadpool(recognize, clip.file)
        except (ValueError, RuntimeError, OSError):
            return JSONResponse({"error": "Cannot decode recording"}, status_code=422)
        return JSONResponse({"text": text or "No speech detected."})


if __name__ == "__main__":
    app = Starlette(routes=[Route("/inference", transcribe, methods=["POST"])])
    uvicorn.run(app, host="127.0.0.1", port=8080, access_log=False)
