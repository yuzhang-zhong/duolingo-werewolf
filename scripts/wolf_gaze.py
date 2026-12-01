"""A reversible side glance for the approved 576px, right-looking wolf portrait."""
import numpy as np
from PIL import Image


def _ease(x):
    return x * x * (3.0 - 2.0 * x)


def _curve(values, coordinates):
    return np.interp(values, *zip(*coordinates))


class _Eye:
    def __init__(self, original, box, ellipse, travel, rim, floor, paper_sample, ink_sample):
        self.box = box
        self.ellipse = ellipse
        self.travel = travel
        self.original = np.asarray(original.crop(box), dtype=np.float32)
        h, w = self.original.shape[:2]
        row, col = np.mgrid[box[1]:box[1] + h, box[0]:box[0] + w]
        self.x, self.y = col, row

        # Use actual clean sclera and pupil samples, including the drawing's slight texture.
        def tile(sample):
            patch = np.asarray(original.crop(sample).convert("RGB"), dtype=np.float32)
            return patch[row % len(patch), col % patch.shape[1]]

        self.paper = tile(paper_sample)
        self.ink = tile(ink_sample)
        right = _curve(row, rim)
        right_slope = (_curve(row + 0.5, rim) - _curve(row - 0.5, rim))
        bottom = _curve(col, floor)
        right_coverage = np.clip((right - col) / np.hypot(1, right_slope) + 0.5, 0, 1)
        bottom_coverage = np.clip(bottom - row + 0.5, 0, 1)
        cx, cy, rx, ry, lean = ellipse
        distance = np.hypot((col - cx - lean * (row - cy)) / rx, (row - cy) / ry)
        near_old_pupil = np.clip((1.24 - distance) * 10, 0, 1)
        # Include the two-pixel light fringe introduced by resampling the original
        # dark-to-white edge. Restoring only dark pixels leaves a ghost of the old iris.
        # The two cuts keep the repair inside the eyelid and lower fur seam.
        rgb = self.original[:, :, :3]
        removal = near_old_pupil * right_coverage * bottom_coverage
        self.clean = rgb + removal[:, :, None] * (self.paper - rgb)
        self.aperture = np.clip((self.clean[:, :, 0] - 85) / 159, 0, 1)
        self.aperture[self.clean[:, :, 0] >= 238] = 1

    def draw(self, frame, progress):
        cx, cy, rx, ry, lean = self.ellipse
        cx += self.travel[0] * progress
        cy += self.travel[1] * progress
        # Integrate subpixel coverage rather than rounding positions to pixels.
        opacity = np.zeros(self.aperture.shape, dtype=np.float32)
        for sub_y in (-0.375, -0.125, 0.125, 0.375):
            dy = self.y + sub_y - cy
            for sub_x in (-0.375, -0.125, 0.125, 0.375):
                dx = self.x + sub_x - cx - lean * dy
                opacity += ((dx / rx) ** 2 + (dy / ry) ** 2 <= 1)
        opacity *= self.aperture / 16
        rgb = self.clean + opacity[:, :, None] * (self.ink - self.paper)
        # The source has a hand-drawn, clipped pupil edge. Hand off over the
        # first two pixels of travel rather than popping to a re-drawn contour.
        blend = _ease(min(abs(self.travel[0]) * progress / 2.2, 1.0))
        patch = self.original.copy()
        patch[:, :, :3] += (rgb - patch[:, :, :3]) * blend
        frame.paste(Image.fromarray(np.clip(np.rint(patch), 0, 255).astype(np.uint8)), self.box)


class WolfGaze:
    def __init__(self, original):
        if original.mode != "RGBA" or original.size != (576, 576):
            raise ValueError("WolfGaze requires the original 576 × 576 RGBA reaction drawing")
        self.original = original
        # The oblique ellipses extend underneath the eyelids. The exposed inner
        # arcs of each original pupil determine its own tilt and aspect ratio.
        self.eyes = [
            _Eye(original, (259, 178, 347, 240), (335.90, 208.60, 14.70, 19.01, 0.146), (-48.0, 1.0),
                 [(184, 310), (186, 319.8), (188, 324.5), (190, 327.9), (192, 330.4),
                  (196, 334.8), (200, 338.0), (204, 340.3), (208, 342.1), (212, 343.4),
                  (216, 344.1), (220, 344.35), (224, 344.0), (229, 343.1)],
                 [(316, 227.3), (323, 227.8), (329, 228.55), (337, 229.65), (344, 230.0)],
                 (290, 199, 308, 215), (327, 201, 337, 214)),
            _Eye(original, (357, 152, 431, 218), (421.02, 183.90, 12.67, 18.11, 0.0515), (-44.0, 1.2),
                 [(158, 404.7), (162, 413.0), (165, 416.6), (168, 419.4), (172, 422.1),
                  (176, 424.3), (180, 425.9), (184, 427.15), (188, 428.15), (192, 428.8), (198, 429.0)],
                 [(404, 200.5), (411, 198.95), (416, 197.85), (422, 196.6), (429, 195.35)],
                 (377, 173, 397, 190), (414, 178, 421, 191)),
        ]

    def at(self, t):
        if t <= 0.36 or t >= 0.86:
            return self.original
        if t < 0.53:
            progress = _ease((t - 0.36) / 0.17)
        elif t <= 0.67:
            progress = 1.0
        else:
            progress = 1.0 - _ease((t - 0.67) / 0.19)
        frame = self.original.copy()
        for eye in self.eyes:
            eye.draw(frame, progress)
        return frame

