from dataclasses import dataclass
from io import BytesIO

from PIL import Image, ImageOps, UnidentifiedImageError
from pillow_heif import register_heif_opener

MAX_UPLOAD_BYTES = 10 * 1024 * 1024
MAX_SOURCE_PIXELS = 30_000_000
MAX_EDGE = 1600

register_heif_opener()


class UnsupportedImage(ValueError):
    pass


class ImageTooLarge(ValueError):
    pass


@dataclass(frozen=True)
class NormalizedImage:
    content: bytes
    width: int
    height: int


def normalize_photo(content: bytes) -> NormalizedImage:
    try:
        with Image.open(BytesIO(content), formats=("JPEG", "PNG", "HEIF")) as source:
            if source.width * source.height > MAX_SOURCE_PIXELS:
                raise ImageTooLarge

            image = ImageOps.exif_transpose(source).convert("RGB")
            image.thumbnail((MAX_EDGE, MAX_EDGE), Image.Resampling.LANCZOS)
            # Store only the same oriented, metadata-free pixels sent to Gemini.
            output = BytesIO()
            image.save(output, format="JPEG", quality=87, optimize=True)
            return NormalizedImage(output.getvalue(), image.width, image.height)
    except Image.DecompressionBombError as error:
        raise ImageTooLarge from error
    except ImageTooLarge:
        raise
    except (UnidentifiedImageError, OSError, SyntaxError, ValueError) as error:
        raise UnsupportedImage from error
